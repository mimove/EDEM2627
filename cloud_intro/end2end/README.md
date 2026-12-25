# E2E · Aldea Virtual Autónoma (Pixel-Art RPG + PostgreSQL)

Simulación 2D estilo **Age of Empires × Stardew Valley** con arquitectura completa **FastAPI + SSE + PostgreSQL 17 + Docker Compose**, diseñada para evolucionar durante todo el Máster en Big Data & Cloud de EDEM.

- **4 aldeanos autónomos** talan madera en el bosque, cruzan el puente del río para picar mineral en la cantera, cultivan el huerto, hornean y comen pan, duermen por la noche, comercian en el mercado y suben de nivel en 5 habilidades.
- **Progresión visual en 7 hitos:** la aldea arranca con **1 sola casa junto al río** y va levantando con andamios reales el **Huerto**, **Pozo de piedra**, **Mercado**, **Posada Roja**, **Molino de Viento** (aspas giratorias), **Forja + Molino de Agua + Faroles nocturnos** y **Torre Cloud IoT**.
- **Ciclo día/noche dinámico (`1× / 2× / 4× / 8×`):** iluminación nocturna real en ventanas, hoguera de la plaza, faroles y luciérnagas.
- **Todo se persiste en PostgreSQL** bajo un contrato común de 4 tablas (`worlds`, `world_state`, `npcs`, `npc_events`), consultable desde el botón **`🗄️ SQL`** integrado en pantalla.

## Estructura

- [`boilerplate/`](./boilerplate/): plantilla base lista para clonar y personalizar tu propia aldea (`world.json`).
- [`examples/aldea_valle/`](./examples/aldea_valle/): ejemplo del profesor (**Aldea del Valle · EDEM** con `Lucía`, `Mateo`, `Sofía` y `Carlos`).
- **Repositorio colaborativo del reto por Pull Requests:** [`github.com/mimove/edem2627-aldea`](https://github.com/mimove/edem2627-aldea) (Fork → rama → PR validada con GitHub Actions para combinar las mejores ideas de la clase en un único Mundo Definitivo).

## Arranque rápido

```bash
# Opción 1: Tu aldea base (boilerplate)
cd boilerplate
docker compose up --build

# Opción 2: Ejemplo Aldea del Valle
cd examples/aldea_valle
docker compose up --build
```

Abrir en el navegador: `http://localhost:8000`

## Personaliza tu aldea (`world.json`)

Edita `world.json` y reinicia el contenedor (`docker compose restart app`):
- `world_id` y `name`: identificador único en base de datos y nombre en el HUD.
- `starting_resources`: recursos iniciales (`wood`, `stone`, `food`).
- `npcs`: tus 4 habitantes (`name`, `role`, `color`, `sprite`).
  - Sprites disponibles (con retrato RPG): `"woman"`, `"hunter"`, `"noble"`, `"princess"`, `"monk"`, `"villager1"`, `"villager2"`, `"villager3"`, `"villager4"`, `"villager5"`.

## Esquema PostgreSQL (contrato común de la clase)

Definido en [`boilerplate/init.sql`](./boilerplate/init.sql):
- `worlds` — catálogo de mundos (`world_id`, `name`, `theme`).
- `world_state` — `day_count` y `external_signal` (`JSONB` con recursos, edificios construidos, clima y última señal externa).
- `npcs` — estado vivo de cada aldeano (`hunger`, `energy`, `mood`, `credits`, `x`, `y`, `current_action`).
- `npc_events` — histórico **append-only** de cada acción, subida de nivel, orden y estímulo externo (`payload_json JSONB`).

Pulsa **`🗄️ SQL`** arriba a la derecha para ejecutar y visualizar en directo las consultas `SELECT`, `GROUP BY` y `JOIN` sobre PostgreSQL.

## Hook abierto para estímulos externos (IoT / Pub/Sub / scripts)

Puedes disparar eventos externos desde los botones de clima del HUD o desde cualquier terminal / script con `POST /api/stimulus`:

```bash
# Desatar tormenta de lluvia en directo (duplica el crecimiento del huerto)
curl -X POST http://localhost:8000/api/stimulus \
  -H "Content-Type: application/json" \
  -d '{"source":"sensor-iot-01","kind":"rain","value":88.4,"message":"🌧 Frente húmedo detectado"}'

# Otros valores de kind con efecto visual inmediato: "festival", "supply", "sun", "iot"
```

## Evolución a lo largo del máster
1. **Local / VirtualBox / Docker:** 1 aldea con contenedor PostgreSQL local.
2. **Cloud SQL (GCP):** apuntar `DATABASE_URL` a Cloud SQL → aldea persistente en la nube.
3. **BigQuery:** ingesta y analítica SQL unificada sobre `npc_events` de todas las aldeas de la clase.
4. **Pub/Sub + IoT / NoSQL:** conectar aldeas entre sí o inyectar telemetría real en tiempo real sobre `/api/stimulus`.
