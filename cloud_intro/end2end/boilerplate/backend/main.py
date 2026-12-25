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
log = logging.getLogger("edem-world")

ROOT = Path(__file__).resolve().parent.parent
FRONTEND_DIR = ROOT / "frontend"
ASSETS_DIR = Path(os.environ.get("ASSETS_DIR", str(ROOT / "assets")))
INIT_SQL_PATH = ROOT / "init.sql"
WORLD_CONFIG_PATH = Path(os.environ.get("WORLD_CONFIG", str(ROOT / "world.json")))
DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
TICK_SECONDS = float(os.environ.get("TICK_SECONDS", "0.14"))

ACTION_EMOJI = {
    "eat": "🍱",
    "coffee": "☕",
    "sleep": "💤",
    "chat": "💬",
    "trade": "🛒",
    "workout": "🏋️",
    "garden": "🌱",
    "repair": "🔧",
    "pilot": "🧭",
    "read": "📖",
    "play": "🎮",
    "attack": "⚔️",
    "disturb": "😠",
    "stimulus": "📡",
    "level_up": "⭐",
    "build": "🏗️",
    "idle": "✨",
}

SKILL_FOR_ACTION = {
    "eat": "cocina",
    "coffee": "cocina",
    "garden": "agricultura",
    "repair": "carpinteria",
    "trade": "comercio",
    "read": "lectura",
    "workout": "resistencia",
}

VILLAGE_UPGRADES = [
    {"id": "well",     "name": "Pozo de piedra",       "prosperity": 18},
    {"id": "bakery",   "name": "Horno de panadería",   "prosperity": 42},
    {"id": "library",  "name": "Sala de lectura",      "prosperity": 72},
    {"id": "festival", "name": "Faroles de la plaza",  "prosperity": 105},
]

SOCIAL_LINES = {
    "calm": [
        ("¿Tomamos café?", "¡Ahora mismo!"),
        ("Qué buen día hace.", "Ideal para pasear."),
        ("¿Cómo va el huerto?", "Crecen muy bien."),
        ("¿Comemos en la taberna?", "Yo invito."),
        ("El pan huele genial.", "Acaba de salir."),
        ("¿Viste al cerdito?", "Anda por la plaza."),
    ],
    "tense": [
        ("Falta leña.", "Habrá que ahorrar."),
        ("Sube el precio del pan.", "No es justo."),
        ("Demasiada discusión.", "Calma, vecinos."),
        ("El taller va atrasado.", "Vamos a ayudar."),
    ],
    "conflict": [
        ("¡Es culpa tuya!", "¡No me culpes!"),
        ("¡Sal de mi camino!", "¡Compórtate!"),
        ("¡Se armó el lío!", "¡Todos a la plaza!"),
        ("Basta de excusas.", "Esto se rompe."),
    ],
    "ruins": [
        ("No queda casi nada.", "Toca empezar de cero."),
        ("Humo en la plaza.", "Aguanta, vecino."),
        ("Qué pena de aldea.", "Solo cenizas…"),
    ],
}

TRADE_ITEMS = ["pan caliente", "café", "manzanas", "miel", "madera", "herramienta", "flores"]

# Normalized map anchors (0..1 x, 0..1 y) matching the 32x19 village clearing
DEFAULT_ANCHORS = {
    "eat":     [(0.23, 0.36), (0.26, 0.38), (0.29, 0.36)],   # Taberna (NW)
    "coffee":  [(0.22, 0.35), (0.27, 0.35)],                 # Terraza café (NW)
    "sleep":   [(0.71, 0.34), (0.76, 0.35), (0.80, 0.34)],   # Casas / Posada (NE)
    "garden":  [(0.20, 0.69), (0.25, 0.72), (0.30, 0.69)],   # Huerto (SW)
    "pilot":   [(0.50, 0.50), (0.47, 0.52), (0.53, 0.52)],   # Ayuntamiento / Plaza
    "chat":    [(0.46, 0.49), (0.54, 0.49), (0.50, 0.56), (0.49, 0.44)], # Plaza central
    "trade":   [(0.45, 0.70), (0.50, 0.72), (0.55, 0.70)],   # Mercado (S)
    "workout": [(0.74, 0.68), (0.79, 0.70), (0.77, 0.64)],   # Zona entreno (SE)
    "repair":  [(0.66, 0.68), (0.69, 0.71), (0.64, 0.65)],   # Taller (SE)
    "read":    [(0.38, 0.34), (0.42, 0.35)],                 # Biblioteca / Mirador (N)
    "play":    [(0.57, 0.35), (0.61, 0.36)],                 # Jardín norte
}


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
        self.anchors: dict[str, list[tuple[float, float]]] = {
            k: [(float(a[0]), float(a[1])) for a in v]
            for k, v in (config.get("anchors") or DEFAULT_ANCHORS).items()
        }
        self.conn = None
        self.db_mode = "memory"

        self.phase: str = "calm"
        self.tension: float = 4.0
        self.day_count: int = 1
        self.prosperity: float = 0.0
        self.unlocked_upgrades: list[str] = []
        self.external_signal: dict[str, Any] | None = None
        self.paused: bool = False
        self.speed: float = 1.0
        self.tick_count: int = 0
        self.recent_events: list[dict[str, Any]] = []
        self.npcs: dict[str, dict[str, Any]] = {}
        self.clients: set[asyncio.Queue[str]] = set()
        self._lock = asyncio.Lock()

        self._init_npcs_from_config()

    def _init_npcs_from_config(self) -> None:
        starts = [(0.44, 0.50), (0.31, 0.71), (0.68, 0.68), (0.29, 0.28)]
        for i, raw in enumerate(self.config["npcs"]):
            sx, sy = starts[i % len(starts)]
            self.npcs[raw["id"]] = {
                "npc_id": raw["id"],
                "name": raw["name"],
                "role": raw["role"],
                "color": raw["color"],
                "look": raw.get("look", {}),
                "hunger": random.uniform(18, 42),
                "energy": random.uniform(62, 92),
                "mood": random.uniform(68, 92),
                "credits": random.randint(85, 130),
                "x": sx,
                "y": sy,
                "target_x": sx,
                "target_y": sy,
                "dir_x": 1.0,
                "dir_y": 0.0,
                "moving": False,
                "current_action": "idle",
                "task_label": "Llegando…",
                "action_ticks": random.randint(2, 10),
                "bubble": "",
                "speech": "",
                "speech_ticks": 0,
                "bubble_ticks": 0,
                "hit_flash": 0,
                "inventory": random.sample(TRADE_ITEMS, 2),
                "relations": {},
                "skills": {"cocina": 1, "agricultura": 1, "carpinteria": 1, "comercio": 1, "lectura": 1, "resistencia": 1},
                "skill_xp": {"cocina": 0, "agricultura": 0, "carpinteria": 0, "comercio": 0, "lectura": 0, "resistencia": 0},
                "level": 1,
                "total_xp": 0,
            }

    def connect_db(self) -> None:
        if not DATABASE_URL or psycopg is None:
            log.warning("DATABASE_URL not set or psycopg unavailable; running in memory mode.")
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
        log.error("Falling back to memory mode after DB retries.")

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
            self.external_signal = ws["external_signal"]
            if isinstance(self.external_signal, dict):
                self.prosperity = float(self.external_signal.get("prosperity", self.prosperity))
                self.unlocked_upgrades = list(self.external_signal.get("unlocked_upgrades", self.unlocked_upgrades))

        for npc in self.npcs.values():
            self.conn.execute(
                """
                INSERT INTO npcs (npc_id, world_id, name, role, color, hunger, energy, mood, credits, x, y, current_action)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                ON CONFLICT (world_id, npc_id) DO NOTHING
                """,
                (
                    npc["npc_id"], self.world_id, npc["name"], npc["role"], npc["color"],
                    npc["hunger"], npc["energy"], npc["mood"], npc["credits"],
                    npc["x"], npc["y"], npc["current_action"],
                ),
            )
        rows = self.conn.execute(
            "SELECT * FROM npcs WHERE world_id = %s", (self.world_id,)
        ).fetchall()
        for r in rows:
            if r["npc_id"] in self.npcs:
                n = self.npcs[r["npc_id"]]
                n["hunger"] = float(r["hunger"])
                n["energy"] = float(r["energy"])
                n["mood"] = float(r["mood"])
                n["credits"] = int(r["credits"])
                # Clamp old grid coordinates (>1.0) into normalized deck coordinates
                rx, ry = float(r["x"]), float(r["y"])
                if 0.1 <= rx <= 0.9 and 0.1 <= ry <= 0.9:
                    n["x"], n["y"] = rx, ry
                    n["target_x"], n["target_y"] = rx, ry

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
                "target_npc_id": e["target_npc_id"],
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
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    RETURNING event_id, created_at
                    """,
                    (self.world_id, npc_id, target_npc_id, action, location, value, Jsonb(payload) if payload else None),
                ).fetchone()
                if row:
                    ev_id = int(row["event_id"])
                    ts_iso = row["created_at"].isoformat()
            except Exception as exc:
                log.warning("Failed to persist event: %s", exc)

        ev = {
            "event_id": ev_id,
            "npc_id": npc_id,
            "npc_name": self.npcs.get(npc_id, {}).get("name", npc_id),
            "target_npc_id": target_npc_id,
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
            sig["prosperity"] = round(self.prosperity, 1)
            sig["unlocked_upgrades"] = self.unlocked_upgrades
            self.external_signal = sig
            self.conn.execute(
                """
                UPDATE world_state
                SET phase=%s, tension=%s, day_count=%s, external_signal=%s, updated_at=NOW()
                WHERE world_id=%s
                """,
                (
                    self.phase, self.tension, self.day_count,
                    Jsonb(self.external_signal) if Jsonb is not None else None,
                    self.world_id,
                ),
            )
            for n in self.npcs.values():
                self.conn.execute(
                    """
                    UPDATE npcs
                    SET hunger=%s, energy=%s, mood=%s, credits=%s, x=%s, y=%s, current_action=%s, updated_at=NOW()
                    WHERE world_id=%s AND npc_id=%s
                    """,
                    (
                        n["hunger"], n["energy"], n["mood"], n["credits"],
                        n["x"], n["y"], n["current_action"],
                        self.world_id, n["npc_id"],
                    ),
                )
        except Exception as exc:
            log.warning("Failed to persist world state: %s", exc)

    def _pick_anchor(self, action: str) -> tuple[float, float]:
        pts = self.anchors.get(action) or self.anchors["chat"]
        bx, by = random.choice(pts)
        return (
            round(max(0.18, min(0.80, bx + random.uniform(-0.025, 0.025))), 4),
            round(max(0.20, min(0.78, by + random.uniform(-0.025, 0.025))), 4),
        )

    def _choose_action(self, n: dict[str, Any]) -> str:
        if self.tension >= 58 and random.random() < (0.28 if self.phase == "conflict" else 0.44):
            return "attack"
        if n["hunger"] > 64:
            return "eat"
        if n["energy"] < 30:
            return random.choice(["sleep", "coffee"])
        if n["mood"] < 38:
            return random.choice(["chat", "play", "garden"])

        role = n["role"].lower()
        weights = {
            "eat": 1.0 + n["hunger"] / 70.0,
            "coffee": 0.95,
            "sleep": 0.55 + (100 - n["energy"]) / 90.0,
            "trade": 1.45 if "mercader" in role or "comerc" in role else 0.85,
            "workout": 1.25 if n["energy"] > 48 else 0.25,
            "garden": 1.1,
            "repair": 1.65 if "ingen" in role else 0.75,
            "pilot": 1.6 if "capitan" in role or "explor" in role else 0.65,
            "read": 0.8,
            "play": 0.75,
            "chat": 1.7,
            "attack": 0.05 + (self.tension / 100.0) * 1.5,
        }
        keys = list(weights.keys())
        return random.choices(keys, weights=[weights[k] for k in keys], k=1)[0]

    def _gain_learning(self, n: dict[str, Any], action: str) -> None:
        if self.phase == "ruins":
            return
        skill = SKILL_FOR_ACTION.get(action)
        if not skill:
            return
        # Reading improves learning speed
        mult = 1.0 + (n["skills"].get("lectura", 1) - 1) * 0.25
        xp_add = round(random.uniform(12, 20) * mult)
        n["skill_xp"][skill] = n["skill_xp"].get(skill, 0) + xp_add
        n["total_xp"] = n.get("total_xp", 0) + xp_add

        # Prosperity grows from productive work (faster when higher skill!)
        if action in ("garden", "repair", "trade", "read"):
            lvl = n["skills"].get(skill, 1)
            self.prosperity += round(2.2 + lvl * 0.9, 1)
            self._check_village_upgrades(n)

        cur_lvl = n["skills"].get(skill, 1)
        need = cur_lvl * 55
        if n["skill_xp"][skill] >= need:
            n["skill_xp"][skill] -= need
            n["skills"][skill] = cur_lvl + 1
            n["level"] = 1 + sum(v - 1 for v in n["skills"].values())
            n["bubble"] = "⭐"
            n["bubble_ticks"] = 22
            n["speech"] = f"¡Mejoré en {skill} (Niv {cur_lvl + 1})!"
            n["speech_ticks"] = 26
            self._persist_event(
                n["npc_id"], "level_up", skill,
                value=cur_lvl + 1,
                message=f"⭐ {n['name']} subió {skill} a nivel {cur_lvl + 1}",
            )

    def _check_village_upgrades(self, builder: dict[str, Any]) -> None:
        for up in VILLAGE_UPGRADES:
            if up["id"] not in self.unlocked_upgrades and self.prosperity >= up["prosperity"]:
                self.unlocked_upgrades.append(up["id"])
                builder["bubble"] = "🏗️"
                builder["bubble_ticks"] = 26
                builder["speech"] = f"¡Construimos {up['name']}!"
                builder["speech_ticks"] = 30
                self._persist_event(
                    builder["npc_id"], "build", up["id"],
                    value=round(self.prosperity, 1),
                    message=f"🏗️ La aldea desbloqueó: {up['name']}",
                )

    def _execute_action(self, n: dict[str, Any], action: str, target: dict[str, Any] | None = None) -> None:
        n["current_action"] = action
        n["bubble"] = ACTION_EMOJI.get(action, "✨")
        n["bubble_ticks"] = 18
        self._gain_learning(n, action)

        if action == "eat":
            n["hunger"] = clamp(n["hunger"] - random.uniform(28, 42))
            n["mood"] = clamp(n["mood"] + 6)
            n["credits"] = max(0, n["credits"] - 8)
            n["task_label"] = "Comiendo en la taberna"
            self._persist_event(n["npc_id"], "eat", "taberna", value=-8, message=f"{n['name']} comió en la taberna (-8)")
        elif action == "coffee":
            n["energy"] = clamp(n["energy"] + 20)
            n["mood"] = clamp(n["mood"] + 5)
            n["speech"] = "Qué buen café"
            n["speech_ticks"] = 18
            n["task_label"] = "Tomando café"
            self._persist_event(n["npc_id"], "coffee", "taberna", value=20, message=f"{n['name']} tomó un café")
        elif action == "sleep":
            n["energy"] = clamp(n["energy"] + random.uniform(35, 50))
            n["mood"] = clamp(n["mood"] + 4)
            n["task_label"] = "Descansando en casa"
            self._persist_event(n["npc_id"], "sleep", "casas", value=1, message=f"{n['name']} descansó en casa")
        elif action == "workout":
            n["energy"] = clamp(n["energy"] - 14)
            n["hunger"] = clamp(n["hunger"] + 10)
            n["mood"] = clamp(n["mood"] + 11)
            n["task_label"] = "Entrenando"
            self._persist_event(n["npc_id"], "workout", "entrenamiento", value=11, message=f"{n['name']} entrenó (+ánimo)")
        elif action == "garden":
            n["mood"] = clamp(n["mood"] + 9)
            n["credits"] += 4
            n["speech"] = "Regando el huerto"
            n["speech_ticks"] = 16
            n["task_label"] = "Trabajando en el huerto"
            self._persist_event(n["npc_id"], "garden", "huerto", value=4, message=f"{n['name']} cuidó el huerto (+4)")
        elif action == "repair":
            n["energy"] = clamp(n["energy"] - 8)
            n["credits"] += 12
            n["speech"] = "Arreglando madera"
            n["speech_ticks"] = 16
            n["task_label"] = "En el taller"
            self._persist_event(n["npc_id"], "repair", "taller", value=12, message=f"{n['name']} trabajó en el taller (+12)")
        elif action == "pilot":
            n["mood"] = clamp(n["mood"] + 4)
            n["speech"] = "Todo en orden"
            n["speech_ticks"] = 16
            n["task_label"] = "Paseando por la plaza"
            self._persist_event(n["npc_id"], "pilot", "plaza", value=1, message=f"{n['name']} revisó la plaza")
        elif action == "read":
            n["energy"] = clamp(n["energy"] + 8)
            n["mood"] = clamp(n["mood"] + 7)
            n["speech"] = "Buena lectura"
            n["speech_ticks"] = 16
            n["task_label"] = "Leyendo"
            self._persist_event(n["npc_id"], "read", "biblioteca", value=1, message=f"{n['name']} estuvo leyendo")
        elif action == "play":
            n["mood"] = clamp(n["mood"] + 12)
            n["energy"] = clamp(n["energy"] - 5)
            n["speech"] = "¡Qué buena tarde!"
            n["speech_ticks"] = 16
            n["task_label"] = "En el jardín"
            self._persist_event(n["npc_id"], "play", "jardin", value=12, message=f"{n['name']} se relajó en el jardín")
        elif action == "trade":
            item = random.choice(TRADE_ITEMS)
            delta = random.randint(10, 26)
            n["credits"] += delta
            n["mood"] = clamp(n["mood"] + 3)
            if len(n["inventory"]) < 4 and item not in n["inventory"]:
                n["inventory"].append(item)
            n["speech"] = f"Vendí {item}"
            n["speech_ticks"] = 18
            n["task_label"] = f"En el mercado ({item})"
            self._persist_event(n["npc_id"], "trade", "mercado", value=delta, message=f"{n['name']} vendió {item} (+{delta})")
        elif action == "chat":
            if target is None:
                others = [o for o in self.npcs.values() if o["npc_id"] != n["npc_id"]]
                target = random.choice(others) if others else None
            pair = random.choice(SOCIAL_LINES.get(self.phase, SOCIAL_LINES["calm"]))
            n["mood"] = clamp(n["mood"] + 8)
            n["speech"] = pair[0]
            n["speech_ticks"] = 24
            n["task_label"] = f"Hablando con {target['name']}" if target else "Saludando"
            if target:
                target["mood"] = clamp(target["mood"] + 6)
                target["speech"] = pair[1]
                target["speech_ticks"] = 24
                target["bubble"] = "💬"
                target["bubble_ticks"] = 18
                n["relations"][target["npc_id"]] = n["relations"].get(target["npc_id"], 0) + 1
                target["relations"][n["npc_id"]] = target["relations"].get(n["npc_id"], 0) + 1
            msg = f"{n['name']} → {target['name']}: \"{pair[0]}\"" if target else f"{n['name']} saludó"
            self._persist_event(n["npc_id"], "chat", "plaza", target["npc_id"] if target else None, value=1, message=msg)
        elif action == "attack":
            if target is None:
                others = [o for o in self.npcs.values() if o["npc_id"] != n["npc_id"]]
                target = random.choice(others) if others else None
            pair = random.choice(SOCIAL_LINES["conflict"])
            n["mood"] = clamp(n["mood"] - 8)
            n["speech"] = pair[0]
            n["speech_ticks"] = 24
            n["task_label"] = f"Discutiendo con {target['name']}" if target else "Alterado"
            if target:
                target["mood"] = clamp(target["mood"] - 18)
                target["energy"] = clamp(target["energy"] - 10)
                target["hit_flash"] = 14
                target["bubble"] = "💢"
                target["bubble_ticks"] = 20
                target["speech"] = pair[1]
                target["speech_ticks"] = 24
                n["relations"][target["npc_id"]] = n["relations"].get(target["npc_id"], 0) - 2
            self.tension = clamp(self.tension + random.uniform(2.5, 4.8))
            self.phase = compute_phase(self.tension)
            msg = f"{n['name']} discutió con {target['name']}" if target else f"{n['name']} perdió los nervios"
            self._persist_event(n["npc_id"], "attack", "plaza", target["npc_id"] if target else None, value=round(self.tension, 1), message=msg)

    async def step(self) -> None:
        async with self._lock:
            if self.paused:
                return
            self.tick_count += 1
            if self.tick_count % 280 == 0:
                self.day_count += 1

            dt_scale = TICK_SECONDS / 0.7
            for n in self.npcs.values():
                n["hunger"] = clamp(n["hunger"] + 0.55 * self.speed * dt_scale)
                n["energy"] = clamp(n["energy"] - 0.35 * self.speed * dt_scale)
                if self.phase in ("conflict", "ruins"):
                    n["mood"] = clamp(n["mood"] - 0.5 * self.speed * dt_scale)
                if n["bubble_ticks"] > 0:
                    n["bubble_ticks"] -= 1
                if n["speech_ticks"] > 0:
                    n["speech_ticks"] -= 1
                if n["hit_flash"] > 0:
                    n["hit_flash"] -= 1

                # Smooth continuous walking in normalized 0..1 deck coordinates
                dx = n["target_x"] - n["x"]
                dy = n["target_y"] - n["y"]
                dist = (dx * dx + dy * dy) ** 0.5
                step_len = 0.0085 * self.speed
                if dist > step_len:
                    nx = dx / dist
                    ny = dy / dist
                    n["x"] += nx * step_len
                    n["y"] += ny * step_len
                    n["dir_x"] = round(nx, 3)
                    n["dir_y"] = round(ny, 3)
                    n["moving"] = True
                else:
                    n["x"], n["y"] = n["target_x"], n["target_y"]
                    n["moving"] = False
                    if n["action_ticks"] > 0:
                        n["action_ticks"] -= 1
                    else:
                        if random.random() < 0.25:
                            # Free casual stroll inside the ship corridors
                            n["target_x"] = round(random.uniform(0.22, 0.76), 4)
                            n["target_y"] = round(random.uniform(0.24, 0.74), 4)
                            n["current_action"] = "idle"
                            n["task_label"] = "Paseando"
                            n["action_ticks"] = random.randint(8, 18)
                        else:
                            act = self._choose_action(n)
                            target = None
                            if act in ("chat", "attack"):
                                others = [o for o in self.npcs.values() if o["npc_id"] != n["npc_id"]]
                                if others:
                                    target = random.choice(others)
                                    n["target_x"] = round(max(0.20, min(0.78, target["x"] + random.uniform(-0.04, 0.04))), 4)
                                    n["target_y"] = round(max(0.22, min(0.76, target["y"] + random.uniform(-0.03, 0.03))), 4)
                            else:
                                n["target_x"], n["target_y"] = self._pick_anchor(act)
                            self._execute_action(n, act, target=target)
                            n["action_ticks"] = random.randint(24, 46)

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
            n["speech"] = random.choice(["¡Eh, para!", "¡Déjame en paz!", "¿Qué haces?"])
            n["speech_ticks"] = 24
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
            self.external_signal = {
                "source": body.source,
                "kind": body.kind,
                "value": body.value,
                "message": body.message,
                "ts": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            }
            if body.tension_delta:
                self.tension = clamp(self.tension + body.tension_delta)
                self.phase = compute_phase(self.tension)
                if body.tension_delta > 0:
                    for n in self.npcs.values():
                        n["mood"] = clamp(n["mood"] - body.tension_delta * 0.8)
            msg = body.message or f"Señal {body.source}/{body.kind}: {body.value}"
            self._persist_event(
                "system", "stimulus", None, value=body.value, message=msg,
                extra={"source": body.source, "kind": body.kind},
            )
            self._persist_state()
            await self._broadcast()
            return self.snapshot()

    def snapshot(self) -> dict[str, Any]:
        has_deck = (ASSETS_DIR / "deck.png").exists()
        return {
            "world": {
                "world_id": self.world_id,
                "name": self.config["name"],
                "theme": self.config["theme"],
                "grid": self.config["grid"],
                "palette": self.config["palette"],
                "zones": self.config["zones"],
                "deck_image": "/assets/deck.png" if has_deck else None,
            },
            "state": {
                "phase": self.phase,
                "tension": round(self.tension, 1),
                "prosperity": round(self.prosperity, 1),
                "unlocked_upgrades": self.unlocked_upgrades,
                "next_upgrade": next((u for u in VILLAGE_UPGRADES if u["id"] not in self.unlocked_upgrades), None),
                "day_count": self.day_count,
                "paused": self.paused,
                "speed": self.speed,
                "db_mode": self.db_mode,
                "external_signal": self.external_signal,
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


app = FastAPI(title="EDEM Virtual World", lifespan=lifespan)
app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")
if ASSETS_DIR.exists():
    app.mount("/assets", StaticFiles(directory=str(ASSETS_DIR)), name="assets")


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
    """Generic external input hook (IoT sensor, Pub/Sub event, script, etc.)."""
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
