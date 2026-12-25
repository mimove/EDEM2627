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
INIT_SQL_PATH = ROOT / "init.sql"
WORLD_CONFIG_PATH = Path(os.environ.get("WORLD_CONFIG", str(ROOT / "world.json")))
DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
TICK_SECONDS = float(os.environ.get("TICK_SECONDS", "0.15"))

ACTION_EMOJI = {
    "eat": "🍎",
    "sleep": "💤",
    "chat": "💬",
    "trade": "🛒",
    "workout": "🏋️",
    "attack": "⚔️",
    "disturb": "😠",
    "stimulus": "📡",
    "idle": "✨",
}

ACTION_LABEL = {
    "eat": "comió",
    "sleep": "descansó",
    "chat": "habló",
    "trade": "comerciando",
    "workout": "entrenó",
    "attack": "atacó",
    "disturb": "fue molestado",
    "stimulus": "estímulo externo",
    "idle": "paseando",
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
        self.zones: dict[str, dict[str, Any]] = {z["id"]: z for z in config["zones"]}
        self.grid_w: int = int(config["grid"]["width"])
        self.grid_h: int = int(config["grid"]["height"])
        self.conn = None
        self.db_mode = "memory"

        self.phase: str = "calm"
        self.tension: float = 4.0
        self.day_count: int = 1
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
        for raw in self.config["npcs"]:
            self.npcs[raw["id"]] = {
                "npc_id": raw["id"],
                "name": raw["name"],
                "role": raw["role"],
                "color": raw["color"],
                "look": raw.get("look", {}),
                "hunger": random.uniform(20, 45),
                "energy": random.uniform(60, 90),
                "mood": random.uniform(65, 90),
                "credits": 100,
                "x": float(raw["x"]),
                "y": float(raw["y"]),
                "target_x": float(raw["x"]),
                "target_y": float(raw["y"]),
                "dir_x": 0.0,
                "dir_y": 0.0,
                "moving": False,
                "current_action": "idle",
                "action_ticks": 0,
                "bubble": "✨",
                "bubble_ticks": 0,
                "hit_flash": 0,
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

        for npc in self.npcs.values():
            self.conn.execute(
                """
                INSERT INTO npcs (npc_id, world_id, name, role, color, hunger, energy, mood, credits, x, y, current_action)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                ON CONFLICT (world_id, npc_id) DO NOTHING
                """,
                (
                    npc["npc_id"],
                    self.world_id,
                    npc["name"],
                    npc["role"],
                    npc["color"],
                    npc["hunger"],
                    npc["energy"],
                    npc["mood"],
                    npc["credits"],
                    npc["x"],
                    npc["y"],
                    npc["current_action"],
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
                n["x"] = float(r["x"])
                n["y"] = float(r["y"])
                n["target_x"] = float(r["x"])
                n["target_y"] = float(r["y"])
                n["current_action"] = r["current_action"]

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
        del self.recent_events[24:]
        return ev

    def _persist_state(self) -> None:
        if self.conn is None:
            return
        try:
            self.conn.execute(
                """
                UPDATE world_state
                SET phase=%s, tension=%s, day_count=%s, external_signal=%s, updated_at=NOW()
                WHERE world_id=%s
                """,
                (
                    self.phase,
                    self.tension,
                    self.day_count,
                    Jsonb(self.external_signal) if (self.external_signal is not None and Jsonb is not None) else None,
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
                        n["hunger"],
                        n["energy"],
                        n["mood"],
                        n["credits"],
                        n["x"],
                        n["y"],
                        n["current_action"],
                        self.world_id,
                        n["npc_id"],
                    ),
                )
        except Exception as exc:
            log.warning("Failed to persist world state: %s", exc)

    def _zone_center(self, zone_id: str) -> tuple[float, float]:
        z = self.zones.get(zone_id) or next(iter(self.zones.values()))
        tx = z["x"] + random.uniform(0.6, max(0.8, z["w"] - 0.6))
        ty = z["y"] + random.uniform(0.6, max(0.8, z["h"] - 0.6))
        return round(tx, 2), round(ty, 2)

    def _choose_action(self, n: dict[str, Any]) -> str:
        # Utility-based autonomous AI
        if self.tension >= 55 and random.random() < (0.28 if self.phase == "conflict" else 0.42):
            return "attack"
        if n["hunger"] > 62:
            return "eat"
        if n["energy"] < 32:
            return "sleep"
        if n["mood"] < 38:
            return random.choice(["chat", "attack" if self.tension >= 30 else "eat"])
        weights = {
            "eat": 1.0 + n["hunger"] / 70.0,
            "sleep": 0.6 + (100 - n["energy"]) / 90.0,
            "trade": 1.4,
            "workout": 1.1 if n["energy"] > 45 else 0.2,
            "chat": 1.5,
            "attack": 0.08 + (self.tension / 100.0) * 1.6,
        }
        keys = list(weights.keys())
        return random.choices(keys, weights=[weights[k] for k in keys], k=1)[0]

    def _execute_action(self, n: dict[str, Any], action: str) -> None:
        n["current_action"] = action
        n["bubble"] = ACTION_EMOJI.get(action, "✨")
        n["bubble_ticks"] = 5

        if action == "eat":
            n["hunger"] = clamp(n["hunger"] - random.uniform(28, 42))
            n["mood"] = clamp(n["mood"] + 6)
            n["credits"] = max(0, n["credits"] - 8)
            self._persist_event(n["npc_id"], "eat", "eat", value=-8, message=f"{n['name']} comió (-8 cr)")
        elif action == "sleep":
            n["energy"] = clamp(n["energy"] + random.uniform(32, 48))
            n["mood"] = clamp(n["mood"] + 4)
            self._persist_event(n["npc_id"], "sleep", "sleep", value=1, message=f"{n['name']} recargó energía")
        elif action == "workout":
            n["energy"] = clamp(n["energy"] - 14)
            n["hunger"] = clamp(n["hunger"] + 12)
            n["mood"] = clamp(n["mood"] + 10)
            self._persist_event(n["npc_id"], "workout", "workout", value=10, message=f"{n['name']} entrenó (+ánimo)")
        elif action == "trade":
            delta = random.randint(10, 26)
            n["credits"] += delta
            n["mood"] = clamp(n["mood"] + 3)
            self._persist_event(n["npc_id"], "trade", "trade", value=delta, message=f"{n['name']} vendió (+{delta} cr)")
        elif action == "chat":
            others = [o for o in self.npcs.values() if o["npc_id"] != n["npc_id"]]
            target = random.choice(others) if others else None
            n["mood"] = clamp(n["mood"] + 8)
            if target:
                target["mood"] = clamp(target["mood"] + 5)
            msg = f"{n['name']} habló con {target['name']}" if target else f"{n['name']} saludó"
            self._persist_event(
                n["npc_id"], "chat", "chat", target["npc_id"] if target else None, value=1, message=msg
            )
        elif action == "attack":
            others = [o for o in self.npcs.values() if o["npc_id"] != n["npc_id"]]
            target = random.choice(others) if others else None
            if target:
                target["mood"] = clamp(target["mood"] - 18)
                target["energy"] = clamp(target["energy"] - 10)
                target["hit_flash"] = 4
                target["bubble"] = "💢"
                target["bubble_ticks"] = 5
            n["mood"] = clamp(n["mood"] - 8)
            # Irreversible accumulation: attacks raise tension
            self.tension = clamp(self.tension + random.uniform(2.5, 5.0))
            self.phase = compute_phase(self.tension)
            msg = f"⚔️ {n['name']} discutió/atacó a {target['name']}" if target else f"{n['name']} perdió los nervios"
            self._persist_event(
                n["npc_id"],
                "attack",
                "chat",
                target["npc_id"] if target else None,
                value=round(self.tension, 1),
                message=msg,
            )

    async def step(self) -> None:
        async with self._lock:
            if self.paused:
                return
            self.tick_count += 1
            if self.tick_count % 90 == 0:
                self.day_count += 1

            # Decay needs slowly (scaled to 0.15s tick)
            dt_scale = TICK_SECONDS / 0.7
            for n in self.npcs.values():
                n["hunger"] = clamp(n["hunger"] + 0.55 * self.speed * dt_scale)
                n["energy"] = clamp(n["energy"] - 0.35 * self.speed * dt_scale)
                if self.phase in ("conflict", "ruins"):
                    n["mood"] = clamp(n["mood"] - 0.6 * self.speed * dt_scale)
                if n["bubble_ticks"] > 0 and self.tick_count % 5 == 0:
                    n["bubble_ticks"] -= 1
                if n["hit_flash"] > 0 and self.tick_count % 4 == 0:
                    n["hit_flash"] -= 1

                # Move smoothly toward target in tiny increments
                dx = n["target_x"] - n["x"]
                dy = n["target_y"] - n["y"]
                dist = (dx * dx + dy * dy) ** 0.5
                step_len = 0.095 * self.speed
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
                        # Mix real room actions with free roaming around the ship/village
                        if random.random() < 0.32:
                            n["target_x"] = round(random.uniform(1.0, self.grid_w - 1.0), 2)
                            n["target_y"] = round(random.uniform(1.0, self.grid_h - 1.0), 2)
                            n["current_action"] = "idle"
                            n["action_ticks"] = random.randint(4, 10)
                        else:
                            act = self._choose_action(n)
                            if act == "attack":
                                others = [o for o in self.npcs.values() if o["npc_id"] != n["npc_id"]]
                                if others:
                                    t = random.choice(others)
                                    n["target_x"], n["target_y"] = t["x"], t["y"]
                            else:
                                n["target_x"], n["target_y"] = self._zone_center(act)
                            self._execute_action(n, act)
                            n["action_ticks"] = random.randint(14, 28)

            if self.tick_count % 20 == 0:
                self._persist_state()
            await self._broadcast()

    async def interact_npc(self, npc_id: str) -> dict[str, Any]:
        async with self._lock:
            n = self.npcs.get(npc_id)
            if not n:
                raise HTTPException(status_code=404, detail="NPC not found")
            n["mood"] = clamp(n["mood"] - 14)
            n["hit_flash"] = 5
            n["bubble"] = "😠"
            n["bubble_ticks"] = 6
            # teamLab irreversible effect: touching/disturbing increases global tension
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
                "system",
                "stimulus",
                None,
                value=body.value,
                message=msg,
                extra={"source": body.source, "kind": body.kind},
            )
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
                "zones": self.config["zones"],
            },
            "state": {
                "phase": self.phase,
                "tension": round(self.tension, 1),
                "day_count": self.day_count,
                "paused": self.paused,
                "speed": self.speed,
                "db_mode": self.db_mode,
                "external_signal": self.external_signal,
            },
            "npcs": list(self.npcs.values()),
            "events": self.recent_events[:14],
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
