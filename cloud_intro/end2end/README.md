# E2E · Mundo Virtual Autónomo (2D)

Inspirado en **_The World of Irreversible Change_** (teamLab, CAHH Valencia):
- 4 NPCs autónomos viven, comen, descansan, entrenan, comercian y hablan.
- **Todo se persiste en PostgreSQL** con un contrato común de tablas.
- **Consecuencia irreversible:** cada conflicto o clic sobre un NPC acumula **tensión** (`calm → tense → conflict → ruins`).

## Estructura

- [`boilerplate/`](./boilerplate/): base neutra para clonar y personalizar tu propio universo (`world.json`).
- [`examples/nave_espacial/`](./examples/nave_espacial/): ejemplo del profesor (**Nave Aurora · Sector 7**) reutilizando el mismo motor.

## Arranque rápido

```bash
# Opción 1: Tu mundo base (boilerplate)
cd boilerplate
docker compose up --build

# Opción 2: Ejemplo nave espacial
cd examples/nave_espacial
docker compose up --build
```

Abrir: `http://localhost:8000`

## Personaliza tu universo

Edita `world.json`:
- `world_id`, `name`, `theme`
- `palette` (cielo día/atardecer/noche, suelo, acento)
- `zones` (salas y mobiliario: `table`, `bed`, `pod`, `market`, `gym`, `fountain`, `reactor`)
- `npcs` (4 personajes: `name`, `role`, `color`, posición inicial)

## Esquema PostgreSQL (contrato común)

Ver [`boilerplate/init.sql`](./boilerplate/init.sql):
- `worlds` — catálogo de universos
- `world_state` — `phase`, `tension` (0–100), `day_count`, `external_signal` (`JSONB` abierto)
- `npcs` — estado actual (`hunger`, `energy`, `mood`, `credits`, posición)
- `npc_events` — histórico append-only de todas las acciones

## Hook abierto para estímulos externos (IoT / Pub/Sub / scripts)

```bash
curl -X POST http://localhost:8000/api/stimulus \
  -H "Content-Type: application/json" \
  -d '{"source":"sensor-1","kind":"env","value":34.5,"tension_delta":8,"message":"Pico detectado"}'
```

## Evolución en el máster
1. **Local / VirtualBox / Docker:** 1 mundo con Postgres local.
2. **Cloud SQL:** cambiar `DATABASE_URL` → mundo persistente en GCP.
3. **BigQuery:** analítica SQL unificada sobre `npc_events` de toda la clase.
4. **Pub/Sub + NoSQL / externo:** conectar mundos entre sí o inyectar estímulos en tiempo real (IoT u otros).
