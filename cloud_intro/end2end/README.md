# E2E · Aldea Virtual Autónoma (Pixel-Art RPG + PostgreSQL)

Simulación 2D estilo **Age of Empires × Stardew Valley** con arquitectura completa **FastAPI + SSE + PostgreSQL 17 + Docker Compose**, diseñada para evolucionar durante todo el Máster en Big Data & Cloud de EDEM.

- **4 aldeanos autónomos** talan madera en el bosque, cruzan el puente del río para picar mineral en la cantera, cultivan el huerto, hornean y comen pan, duermen por la noche, comercian en el mercado y suben de nivel en 5 habilidades.
- **Progresión visual en 7 hitos:** la aldea arranca con **1 sola casa junto al río** y va levantando con andamios reales el **Huerto**, **Pozo de piedra**, **Mercado**, **Posada Roja**, **Molino de Viento** (aspas giratorias), **Forja + Molino de Agua + Faroles nocturnos** y **Torre Cloud IoT**.
- **Expansión:** mapa de 80 × 46 casillas con lagunas, bosques, dos nuevas aldeas y cuatro edificios adicionales con bonificaciones. Tras estos proyectos siguen las mejoras de las aldeas, el huerto, el mercado y la forja. Los aldeanos también trabajan en las nuevas aldeas. El terreno tiene límites fijos.
- **Ciclo día/noche dinámico (`1× / 2× / 4× / 8×`):** iluminación nocturna real en ventanas, hoguera de la plaza, faroles y luciérnagas.
- **El estado y los eventos se guardan en PostgreSQL** bajo un contrato común de 4 tablas (`worlds`, `world_state`, `npcs`, `npc_events`), consultable desde el botón **`🗄️ SQL`** integrado en pantalla.

## Prácticas del ejercicio E2E

1. **[Aldea local y PostgreSQL](docs/01-aldea-postgresql.md):** despliegue paso a paso y consultas manuales con `psql` o DBeaver.
2. **[Aldeas conectadas mediante una VM](docs/02-aldeas-conectadas.md):** propuesta posterior, pendiente de implementación. La aldea actual todavía no permite viajar entre máquinas.

La iteración creativa y las propuestas con IA son una fase posterior, abierta al alumnado.

## Una aldea común para toda la clase

El punto de partida del alumnado es el repositorio colaborativo [mimove/edem2627-aldea](https://github.com/mimove/edem2627-aldea): contiene la aldea completa, sus datos y el despliegue. Cada alumno crea un fork, la ejecuta, desarrolla su propuesta y abre una PR contra ese repositorio. El profesor revisa e integra las propuestas.

La carpeta `boilerplate/` de este repositorio se conserva como copia técnica usada por `examples/aldea_valle/` para el ejemplo del profesor; no es una plantilla distinta que los alumnos deban completar.

## Arranque de la aldea común

```bash
git clone https://github.com/TU_USUARIO/edem2627-aldea.git
cd edem2627-aldea
docker compose up --build -d
```

Sustituye `TU_USUARIO` por tu usuario de GitHub después de crear el fork. Abre `http://localhost:8000` y sigue la [práctica paso a paso](docs/01-aldea-postgresql.md). El repositorio colaborativo usa por defecto la base `edem_world`; el ejemplo local del profesor usa `edem_aldea`.

## Configuración de la aldea (`world.json`)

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
