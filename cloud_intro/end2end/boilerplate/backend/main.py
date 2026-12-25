from __future__ import annotations

import asyncio
import json
import logging
import os
import random
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

try:
    import psycopg
    from psycopg.rows import dict_row
    from psycopg.types.json import Jsonb
except Exception:  # pragma: no cover
    psycopg = None
    dict_row = None
    Jsonb = None

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("edem-village")

ROOT = Path(__file__).resolve().parent.parent
FRONTEND_DIR = ROOT / "frontend"
INIT_SQL_PATH = ROOT / "init.sql"
WORLD_CONFIG_PATH = Path(os.environ.get("WORLD_CONFIG", str(ROOT / "world.json")))
DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
TICK_SECONDS = float(os.environ.get("TICK_SECONDS", "0.14"))

ACTION_EMOJI = {
    "chop": "🪓",
    "mine": "⛏️",
    "farm": "🌾",
    "eat": "🍞",
    "sleep": "💤",
    "trade": "🪙",
    "chat": "💬",
    "build": "🏗️",
    "attack": "⚔️",
    "disturb": "😠",
    "stimulus": "📡",
    "level_up": "⭐",
    "idle": "🚶",
}

SOCIAL_LINES = {
    "calm": [
        ("¡Hace falta madera!", "Voy al bosque."),
        ("Buen día para construir.", "Vamos con ello."),
        ("¿Cómo va la cantera?", "Sacando buena piedra."),
        ("La aldea va creciendo.", "Da gusto verla."),
        ("¿Viste al cerdito?", "Anda por la plaza."),
        ("Falta comida.", "Pasaré por el huerto."),
    ],
    "tense": [
        ("Falta leña.", "Habrá que trabajar más."),
        ("Se acaba la piedra.", "No llegamos."),
        ("Demasiadas disputas.", "Calma, vecinos."),
        ("Hay que proteger la casa.", "Todos a una."),
    ],
    "conflict": [
        ("¡Es culpa tuya!", "¡No me culpes!"),
        ("¡Sal de mi camino!", "¡Compórtate!"),
        ("¡Deja de holgazanear!", "¡Hazlo tú!"),
        ("Se va a perder todo.", "Basta ya."),
    ],
    "ruins": [
        ("Solo quedan cenizas.", "Habrá que empezar."),
        ("Se ha perdido la aldea.", "Aguanta."),
        ("Qué silencio.", "No queda nada."),
    ],
}

# Road graph nodes in normalized 0..1 map coords (32x19 village)
NODES: dict[str, tuple[float, float]] = {
    "hub":      (0.50, 0.50),  # Central crossroads / plaza
    "west":     (0.28, 0.50),  # West road junction
    "east":     (0.72, 0.50),  # East road junction
    "house1":   (0.28, 0.34),  # Starting main house (NW)
    "forest":   (0.16, 0.34),  # Forest logging spot (far NW)
    "quarry":   (0.84, 0.34),  # Stone quarry (far NE)
    "farm":     (0.28, 0.69),  # Huerto (SW)
    "well":     (0.41, 0.50),  # Stone well (center-west)
    "market":   (0.50, 0.69),  # Market stall (S)
    "house2":   (0.72, 0.34),  # Second house (NE)
    "workshop": (0.72, 0.69),  # Workshop / forge (SE)
}

NEIGHBORS: dict[str, list[str]] = {
    "hub":      ["well", "east", "market"],
    "well":     ["hub", "west"],
    "west":     ["well", "house1", "farm"],
    "house1":   ["west", "forest"],
    "forest":   ["house1"],
    "farm":     ["west"],
    "east":     ["hub", "house2", "workshop"],
    "house2":   ["east", "quarry"],
    "quarry":   ["house2"],
    "workshop": ["east"],
    "market":   ["hub"],
}

# Age of Empires building progression!
BUILDINGS = [
    {"id": "farm",     "name": "Huerto",          "wood": 10, "stone": 0},
    {"id": "well",     "name": "Pozo de piedra",  "wood": 8,  "stone": 10},
    {"id": "market",   "name": "Mercado",         "wood": 18, "stone": 12},
    {"id": "house2",   "name": "Segunda casa",    "wood": 24, "stone": 18},
    {"id": "workshop", "name": "Taller y faroles","wood": 30, "stone": 24},
]

SKILL_FOR_ACTION = {
    "chop": "tala",
    "mine": "canteria",
    "farm": "agricultura",
    "trade": "comercio",
    "build": "construccion",
}


def find_path(start: str, goal: str) -> list[str]:
    if start == goal:
        return [goal]
    queue = [[start]]
    seen = {start}
    while queue:
        path = queue.pop(0)
        node = path[-1]
        for nxt in NEIGHBORS.get(node, []):
            if nxt in seen:
                continue
            new_p = path + [nxt]
            if nxt == goal:
                return new_p
            seen.add(nxt)
            queue.append(new_p)
    return [goal]


def compute_phase(tension: float) -> str:
    if tension >= 85:
        return "ruins"
    if tension >= 60:
        return "conflict"
    if tension >= 30:
        return "tense"
    return "calm"


def clamp(v: float, lo: float = 0.0, hi: float = 100.0) -> float:
    return max(lo, min(hi, v))


class StimulusBody(BaseModel):
    source: str = "external"
    kind: str = "generic"
    value: float | None = None
    tension_delta: float = 0.0
    message: str | None = None


class SimControlBody(BaseModel):
    paused: bool | None = None
    speed: float | None = None


class WorldStore:
    def __init__(self, config: dict[str, Any]) -> None:
        self.config = config
        self.world_id: str = config["world_id"]
        self.conn = None
        self.db_mode = "memory"

        self.phase: str = "calm"
        self.tension: float = 0.0
        self.day_count: int = 1
        self.resources: dict[str, int] = {"wood": 4, "stone": 2, "food": 12}
        self.unlocked_buildings: list[str] = []
        self.external_signal: dict[str, Any] | None = None
        self.paused: bool = False
        self.speed: float = 1.0
        self.tick_count: int = 0
        self.recent_events: list[dict[str, Any]] = []
        self.npcs: dict[str, dict[str, Any]] = {}
        self.clients: set[asyncio.Queue[str]] = set()
        self._lock = asyncio.Lock()

        self._init_npcs()

    def _init_npcs(self) -> None:
        start_nodes = ["house1", "hub", "west", "east"]
        for i, raw in enumerate(self.config["npcs"]):
            nd = start_nodes[i % len(start_nodes)]
            sx, sy = NODES[nd]
            self.npcs[raw["id"]] = {
                "npc_id": raw["id"],
                "name": raw["name"],
                "role": raw["role"],
                "color": raw["color"],
                "hunger": random.uniform(15, 38),
                "energy": random.uniform(68, 95),
                "mood": random.uniform(72, 95),
                "credits": 20,
                "x": sx,
                "y": sy,
                "node": nd,
                "path": [],
                "pending_action": None,
                "pending_target": None,
                "moving": False,
                "current_action": "idle",
                "task_label": "En la aldea",
                "wait_ticks": random.randint(4, 14),
                "bubble": "",
                "bubble_ticks": 0,
                "speech": "",
                "speech_ticks": 0,
                "hit_flash": 0,
                "skills": {"tala": 1, "canteria": 1, "agricultura": 1, "comercio": 1, "construccion": 1},
                "skill_xp": {"tala": 0, "canteria": 0, "agricultura": 0, "comercio": 0, "construccion": 0},
                "level": 1,
            }

    def connect_db(self) -> None:
        if not DATABASE_URL or psycopg is None:
            log.warning("Running in memory mode (no PostgreSQL).")
            return
        for attempt in range(1, 8):
            try:
                conn = psycopg.connect(DATABASE_URL, autocommit=True, row_factory=dict_row)
                if INIT_SQL_PATH.exists():
                    conn.execute(INIT_SQL_PATH.read_text(encoding="utf-8"))
                self.conn = conn
                self.db_mode = "postgres"
                log.info("Connected to PostgreSQL (%s)", self.world_id)
                self._bootstrap_db()
                return
            except Exception as exc:
                log.warning("DB connect attempt %d failed: %s", attempt, exc)
                time.sleep(1.5)
        log.error("Falling back to memory mode.")

    def close_db(self) -> None:
        if self.conn is not None:
            try:
                self.conn.close()
            except Exception:
                pass
            self.conn = None

    def _bootstrap_db(self) -> None:
        assert self.conn is not None
        self.conn.execute(
            """
            INSERT INTO worlds (world_id, name, theme)
            VALUES (%s, %s, %s)
            ON CONFLICT (world_id) DO UPDATE SET name = EXCLUDED.name, theme = EXCLUDED.theme
            """,
            (self.world_id, self.config["name"], self.config["theme"]),
        )
        self.conn.execute(
            """
            INSERT INTO world_state (world_id, phase, tension, day_count)
            VALUES (%s, %s, %s, %s)
            ON CONFLICT (world_id) DO NOTHING
            """,
            (self.world_id, self.phase, self.tension, self.day_count),
        )
        ws = self.conn.execute(
            "SELECT phase, tension, day_count, external_signal FROM world_state WHERE world_id = %s",
            (self.world_id,),
        ).fetchone()
        if ws:
            self.phase = ws["phase"]
            self.tension = float(ws["tension"])
            self.day_count = int(ws["day_count"])
            sig = ws["external_signal"]
            if isinstance(sig, dict):
                self.external_signal = sig
                if isinstance(sig.get("resources"), dict):
                    self.resources = {k: int(v) for k, v in sig["resources"].items()}
                if isinstance(sig.get("unlocked_buildings"), list):
                    self.unlocked_buildings = list(sig["unlocked_buildings"])

        for n in self.npcs.values():
            self.conn.execute(
                """
                INSERT INTO npcs (npc_id, world_id, name, role, color, hunger, energy, mood, credits, x, y, current_action)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                ON CONFLICT (world_id, npc_id) DO NOTHING
                """,
                (
                    n["npc_id"], self.world_id, n["name"], n["role"], n["color"],
                    n["hunger"], n["energy"], n["mood"], n["credits"], n["x"], n["y"], n["current_action"],
                ),
            )

        evs = self.conn.execute(
            """
            SELECT event_id, npc_id, target_npc_id, action, location, value, payload_json, created_at
            FROM npc_events WHERE world_id = %s ORDER BY created_at DESC LIMIT 20
            """,
            (self.world_id,),
        ).fetchall()
        self.recent_events = [
            {
                "event_id": int(e["event_id"]),
                "npc_id": e["npc_id"],
                "npc_name": self.npcs.get(e["npc_id"], {}).get("name", e["npc_id"]),
                "action": e["action"],
                "emoji": ACTION_EMOJI.get(e["action"], "•"),
                "location": e["location"],
                "value": e["value"],
                "message": (e["payload_json"] or {}).get("message") if isinstance(e["payload_json"], dict) else None,
                "ts": e["created_at"].isoformat(),
            }
            for e in evs
        ]

    def _persist_event(
        self,
        npc_id: str,
        action: str,
        location: str | None = None,
        target_npc_id: str | None = None,
        value: float | None = None,
        message: str | None = None,
        extra: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {}
        if message:
            payload["message"] = message
        if extra:
            payload.update(extra)
        ev_id = int(time.time() * 1000) % 1_000_000_000
        ts_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

        if self.conn is not None and Jsonb is not None:
            try:
                row = self.conn.execute(
                    """
                    INSERT INTO npc_events (world_id, npc_id, target_npc_id, action, location, value, payload_json)
                    VALUES (%s,%s,%s,%s,%s,%s,%s)
                    RETURNING event_id, created_at
                    """,
                    (self.world_id, npc_id, target_npc_id, action, location, value, Jsonb(payload) if payload else None),
                ).fetchone()
                if row:
                    ev_id = int(row["event_id"])
                    ts_iso = row["created_at"].isoformat()
            except Exception as exc:
                log.warning("Event persist failed: %s", exc)

        ev = {
            "event_id": ev_id,
            "npc_id": npc_id,
            "npc_name": self.npcs.get(npc_id, {}).get("name", npc_id),
            "action": action,
            "emoji": ACTION_EMOJI.get(action, "•"),
            "location": location,
            "value": value,
            "message": message,
            "ts": ts_iso,
        }
        self.recent_events.insert(0, ev)
        del self.recent_events[28:]
        return ev

    def _persist_state(self) -> None:
        if self.conn is None:
            return
        try:
            sig = dict(self.external_signal) if isinstance(self.external_signal, dict) else {}
            sig["resources"] = self.resources
            sig["unlocked_buildings"] = self.unlocked_buildings
            self.external_signal = sig
            self.conn.execute(
                """
                UPDATE world_state
                SET phase=%s, tension=%s, day_count=%s, external_signal=%s, updated_at=NOW()
                WHERE world_id=%s
                """,
                (self.phase, self.tension, self.day_count, Jsonb(sig) if Jsonb else None, self.world_id),
            )
            for n in self.npcs.values():
                self.conn.execute(
                    """
                    UPDATE npcs
                    SET hunger=%s, energy=%s, mood=%s, credits=%s, x=%s, y=%s, current_action=%s, updated_at=NOW()
                    WHERE world_id=%s AND npc_id=%s
                    """,
                    (n["hunger"], n["energy"], n["mood"], n["credits"], n["x"], n["y"], n["current_action"], self.world_id, n["npc_id"]),
                )
        except Exception as exc:
            log.warning("State persist failed: %s", exc)

    def _next_building(self) -> dict[str, Any] | None:
        for b in BUILDINGS:
            if b["id"] not in self.unlocked_buildings:
                return b
        return None

    def _gain_xp(self, n: dict[str, Any], action: str) -> None:
        skill = SKILL_FOR_ACTION.get(action)
        if not skill:
            return
        n["skill_xp"][skill] = n["skill_xp"].get(skill, 0) + random.randint(14, 22)
        cur = n["skills"].get(skill, 1)
        if n["skill_xp"][skill] >= cur * 45:
            n["skill_xp"][skill] -= cur * 45
            n["skills"][skill] = cur + 1
            n["level"] = 1 + sum(v - 1 for v in n["skills"].values())
            n["bubble"] = "⭐"
            n["bubble_ticks"] = 20
            self._persist_event(n["npc_id"], "level_up", skill, value=cur + 1, message=f"⭐ {n['name']} subió {skill} a nivel {cur + 1}")

    def _assign_next_task(self, n: dict[str, Any]) -> None:
        nxt = self._next_building()
        # Priority 1: construct next building as soon as resources suffice!
        if nxt and self.phase != "ruins" and self.resources["wood"] >= nxt["wood"] and self.resources["stone"] >= nxt["stone"]:
            dest = nxt["id"] if nxt["id"] in NODES else "hub"
            n["pending_action"] = "build"
            n["pending_target"] = nxt["id"]
            n["path"] = find_path(n["node"], dest)[1:]
            n["task_label"] = f"Yendo a construir {nxt['name']}"
            return

        # Priority 2: survival needs
        if n["hunger"] > 65 and self.resources["food"] > 0:
            dest = "house1"
            n["pending_action"] = "eat"
            n["path"] = find_path(n["node"], dest)[1:]
            n["task_label"] = "Yendo a comer"
            return
        if n["energy"] < 28:
            dest = "house2" if ("house2" in self.unlocked_buildings and random.random() < 0.5) else "house1"
            n["pending_action"] = "sleep"
            n["path"] = find_path(n["node"], dest)[1:]
            n["task_label"] = "Yendo a descansar"
            return

        # Priority 3: conflict when tension high
        if self.tension >= 58 and random.random() < 0.35:
            n["pending_action"] = "attack"
            n["path"] = find_path(n["node"], "hub")[1:]
            n["task_label"] = "Alterado hacia la plaza"
            return

        # Priority 4: Age of Empires gathering weighted by what's needed for next building!
        w_chop = 1.6 + (2.0 if nxt and self.resources["wood"] < nxt["wood"] else 0.0)
        w_mine = 1.2 + (2.2 if nxt and self.resources["stone"] < nxt["stone"] else 0.0)
        w_farm = (1.9 if self.resources["food"] < 15 else 1.1) if "farm" in self.unlocked_buildings else 0.0
        w_trade = 1.4 if "market" in self.unlocked_buildings else 0.0
        w_chat = 1.1

        choices = [("chop", w_chop), ("mine", w_mine), ("farm", w_farm), ("trade", w_trade), ("chat", w_chat)]
        choices = [(k, w) for k, w in choices if w > 0]
        act = random.choices([k for k, _ in choices], weights=[w for _, w in choices], k=1)[0]

        dest_map = {
            "chop": "forest",
            "mine": "quarry",
            "farm": "farm",
            "trade": "market",
            "chat": random.choice(["hub", "well"] if "well" in self.unlocked_buildings else ["hub"]),
        }
        dest = dest_map[act]
        n["pending_action"] = act
        n["path"] = find_path(n["node"], dest)[1:]
        label_map = {
            "chop": "Hacia el bosque",
            "mine": "Hacia la cantera",
            "farm": "Hacia el huerto",
            "trade": "Hacia el mercado",
            "chat": "Hacia la plaza",
        }
        n["task_label"] = label_map[act]

    def _finish_action(self, n: dict[str, Any]) -> None:
        act = n["pending_action"]
        n["pending_action"] = None
        if not act:
            return
        n["current_action"] = act
        n["bubble"] = ACTION_EMOJI.get(act, "✨")
        n["bubble_ticks"] = 18

        if act == "chop":
            gain = 2 + n["skills"].get("tala", 1)
            self.resources["wood"] += gain
            n["energy"] = clamp(n["energy"] - 7)
            n["task_label"] = f"Talando (+{gain} madera)"
            n["speech"] = f"+{gain} madera"
            n["speech_ticks"] = 14
            self._gain_xp(n, "chop")
            self._persist_event(n["npc_id"], "chop", "bosque", value=gain, message=f"{n['name']} taló +{gain} madera")
        elif act == "mine":
            gain = 2 + n["skills"].get("canteria", 1)
            self.resources["stone"] += gain
            n["energy"] = clamp(n["energy"] - 8)
            n["task_label"] = f"Picando (+{gain} piedra)"
            n["speech"] = f"+{gain} piedra"
            n["speech_ticks"] = 14
            self._gain_xp(n, "mine")
            self._persist_event(n["npc_id"], "mine", "cantera", value=gain, message=f"{n['name']} picó +{gain} piedra")
        elif act == "farm":
            gain = 3 + n["skills"].get("agricultura", 1)
            self.resources["food"] += gain
            n["energy"] = clamp(n["energy"] - 5)
            n["task_label"] = f"Cosechando (+{gain} comida)"
            n["speech"] = f"+{gain} comida"
            n["speech_ticks"] = 14
            self._gain_xp(n, "farm")
            self._persist_event(n["npc_id"], "farm", "huerto", value=gain, message=f"{n['name']} cosechó +{gain} comida")
        elif act == "build":
            nxt = self._next_building()
            if nxt and self.resources["wood"] >= nxt["wood"] and self.resources["stone"] >= nxt["stone"]:
                self.resources["wood"] -= nxt["wood"]
                self.resources["stone"] -= nxt["stone"]
                self.unlocked_buildings.append(nxt["id"])
                n["mood"] = clamp(n["mood"] + 15)
                n["speech"] = f"¡Construido: {nxt['name']}!"
                n["speech_ticks"] = 28
                n["task_label"] = f"Construyó {nxt['name']}"
                self._gain_xp(n, "build")
                self._persist_event(n["npc_id"], "build", nxt["id"], value=1, message=f"🏗️ {n['name']} construyó: {nxt['name']}")
                self._persist_state()
        elif act == "eat":
            if self.resources["food"] > 0:
                self.resources["food"] = max(0, self.resources["food"] - 2)
                n["hunger"] = clamp(n["hunger"] - 42)
                n["mood"] = clamp(n["mood"] + 6)
                n["task_label"] = "Comiendo en casa"
                self._persist_event(n["npc_id"], "eat", "casa", value=-2, message=f"{n['name']} comió en casa")
        elif act == "sleep":
            n["energy"] = clamp(n["energy"] + 45)
            n["mood"] = clamp(n["mood"] + 5)
            n["task_label"] = "Descansando"
            self._persist_event(n["npc_id"], "sleep", "casa", value=1, message=f"{n['name']} descansó")
        elif act == "trade":
            gain = random.randint(8, 18) + n["skills"].get("comercio", 1) * 2
            n["credits"] += gain
            n["speech"] = f"+{gain} monedas"
            n["speech_ticks"] = 14
            n["task_label"] = "Comerciando"
            self._gain_xp(n, "trade")
            self._persist_event(n["npc_id"], "trade", "mercado", value=gain, message=f"{n['name']} comerció (+{gain} monedas)")
        elif act == "chat":
            others = [o for o in self.npcs.values() if o["npc_id"] != n["npc_id"]]
            target = random.choice(others) if others else None
            pair = random.choice(SOCIAL_LINES.get(self.phase, SOCIAL_LINES["calm"]))
            n["mood"] = clamp(n["mood"] + 8)
            n["speech"] = pair[0]
            n["speech_ticks"] = 22
            n["task_label"] = f"Hablando con {target['name']}" if target else "Saludando"
            if target:
                target["speech"] = pair[1]
                target["speech_ticks"] = 22
                target["mood"] = clamp(target["mood"] + 6)
            self._persist_event(n["npc_id"], "chat", "plaza", target["npc_id"] if target else None, value=1, message=f"{n['name']}: \"{pair[0]}\"")
        elif act == "attack":
            others = [o for o in self.npcs.values() if o["npc_id"] != n["npc_id"]]
            target = random.choice(others) if others else None
            pair = random.choice(SOCIAL_LINES["conflict"])
            n["speech"] = pair[0]
            n["speech_ticks"] = 22
            if target:
                target["mood"] = clamp(target["mood"] - 16)
                target["hit_flash"] = 14
                target["speech"] = pair[1]
                target["speech_ticks"] = 22
            self.tension = clamp(self.tension + random.uniform(3.0, 5.5))
            self.phase = compute_phase(self.tension)
            self._persist_event(n["npc_id"], "attack", "plaza", target["npc_id"] if target else None, value=round(self.tension, 1), message=f"{n['name']} discutió en la plaza")

    async def step(self) -> None:
        async with self._lock:
            if self.paused:
                return
            self.tick_count += 1
            if self.tick_count % 280 == 0:
                self.day_count += 1

            dt_scale = TICK_SECONDS / 0.7
            for n in self.npcs.values():
                n["hunger"] = clamp(n["hunger"] + 0.45 * self.speed * dt_scale)
                n["energy"] = clamp(n["energy"] - 0.30 * self.speed * dt_scale)
                if n["bubble_ticks"] > 0:
                    n["bubble_ticks"] -= 1
                if n["speech_ticks"] > 0:
                    n["speech_ticks"] -= 1
                if n["hit_flash"] > 0:
                    n["hit_flash"] -= 1

                # Follow road waypoint path strictly!
                if n["path"]:
                    nxt_node = n["path"][0]
                    tx, ty = NODES[nxt_node]
                    dx = tx - n["x"]
                    dy = ty - n["y"]
                    dist = (dx * dx + dy * dy) ** 0.5
                    step_len = 0.0082 * self.speed
                    if dist > step_len:
                        n["x"] += (dx / dist) * step_len
                        n["y"] += (dy / dist) * step_len
                        n["moving"] = True
                    else:
                        n["x"], n["y"] = tx, ty
                        n["node"] = nxt_node
                        n["path"].pop(0)
                        if not n["path"]:
                            n["moving"] = False
                            self._finish_action(n)
                            n["wait_ticks"] = random.randint(16, 28)
                else:
                    n["moving"] = False
                    if n["wait_ticks"] > 0:
                        n["wait_ticks"] -= 1
                    else:
                        self._assign_next_task(n)

            if self.tick_count % 22 == 0:
                self._persist_state()
            await self._broadcast()

    async def interact_npc(self, npc_id: str) -> dict[str, Any]:
        async with self._lock:
            n = self.npcs.get(npc_id)
            if not n:
                raise HTTPException(status_code=404, detail="NPC not found")
            n["mood"] = clamp(n["mood"] - 14)
            n["hit_flash"] = 14
            n["bubble"] = "😠"
            n["bubble_ticks"] = 22
            n["speech"] = random.choice(["¡Eh, para!", "¡Déjame trabajar!", "¿Qué haces?"])
            n["speech_ticks"] = 22
            self.tension = clamp(self.tension + random.uniform(4.5, 7.5))
            old_phase = self.phase
            self.phase = compute_phase(self.tension)
            msg = f"Molestaste a {n['name']} (tensión {round(self.tension)}%)"
            if self.phase != old_phase:
                msg += f" → fase {self.phase.upper()}"
            self._persist_event(n["npc_id"], "disturb", None, value=round(self.tension, 1), message=msg)
            self._persist_state()
            await self._broadcast()
            return self.snapshot()

    async def apply_stimulus(self, body: StimulusBody) -> dict[str, Any]:
        async with self._lock:
            sig = dict(self.external_signal) if isinstance(self.external_signal, dict) else {}
            sig["last_stimulus"] = {"source": body.source, "kind": body.kind, "value": body.value, "message": body.message}
            self.external_signal = sig
            if body.tension_delta:
                self.tension = clamp(self.tension + body.tension_delta)
                self.phase = compute_phase(self.tension)
            msg = body.message or f"Señal {body.source}/{body.kind}: {body.value}"
            self._persist_event("system", "stimulus", None, value=body.value, message=msg)
            self._persist_state()
            await self._broadcast()
            return self.snapshot()

    def snapshot(self) -> dict[str, Any]:
        return {
            "world": {
                "world_id": self.world_id,
                "name": self.config["name"],
                "theme": self.config["theme"],
                "grid": self.config["grid"],
                "palette": self.config["palette"],
            },
            "state": {
                "phase": self.phase,
                "tension": round(self.tension, 1),
                "resources": self.resources,
                "unlocked_buildings": self.unlocked_buildings,
                "next_building": self._next_building(),
                "day_count": self.day_count,
                "paused": self.paused,
                "speed": self.speed,
                "db_mode": self.db_mode,
            },
            "npcs": list(self.npcs.values()),
            "events": self.recent_events[:16],
        }

    async def _broadcast(self) -> None:
        if not self.clients:
            return
        payload = json.dumps(self.snapshot(), ensure_ascii=False)
        dead: list[asyncio.Queue[str]] = []
        for q in list(self.clients):
            try:
                if q.full():
                    q.get_nowait()
                q.put_nowait(payload)
            except Exception:
                dead.append(q)
        for q in dead:
            self.clients.discard(q)


def load_config() -> dict[str, Any]:
    return json.loads(WORLD_CONFIG_PATH.read_text(encoding="utf-8"))


store = WorldStore(load_config())


async def sim_loop() -> None:
    while True:
        await asyncio.sleep(TICK_SECONDS)
        try:
            await store.step()
        except Exception as exc:
            log.exception("Simulation tick error: %s", exc)


@asynccontextmanager
async def lifespan(_: FastAPI):
    store.connect_db()
    task = asyncio.create_task(sim_loop())
    try:
        yield
    finally:
        task.cancel()
        store.close_db()


app = FastAPI(title="EDEM Virtual Village", lifespan=lifespan)
app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")


@app.get("/")
async def index() -> FileResponse:
    return FileResponse(str(FRONTEND_DIR / "index.html"))


@app.get("/api/state")
async def get_state() -> dict[str, Any]:
    return store.snapshot()


@app.post("/api/npcs/{npc_id}/interact")
async def interact_npc(npc_id: str) -> dict[str, Any]:
    return await store.interact_npc(npc_id)


@app.post("/api/stimulus")
async def stimulus(body: StimulusBody) -> dict[str, Any]:
    return await store.apply_stimulus(body)


@app.post("/api/sim")
async def sim_control(body: SimControlBody) -> dict[str, Any]:
    if body.paused is not None:
        store.paused = body.paused
    if body.speed is not None:
        store.speed = max(0.5, min(4.0, body.speed))
    await store._broadcast()
    return store.snapshot()


@app.get("/events")
async def sse_events() -> StreamingResponse:
    q: asyncio.Queue[str] = asyncio.Queue(maxsize=4)
    store.clients.add(q)

    async def gen():
        try:
            yield f"data: {json.dumps(store.snapshot(), ensure_ascii=False)}\n\n"
            while True:
                try:
                    msg = await asyncio.wait_for(q.get(), timeout=15.0)
                    yield f"data: {msg}\n\n"
                except asyncio.TimeoutError:
                    yield ": ping\n\n"
        finally:
            store.clients.discard(q)

    return StreamingResponse(
        gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
