# E2E · La aldea compartida

El ejercicio E2E del módulo Cloud & Almacenamiento parte de una aldea virtual autónoma en tiempo real: cada mundo genera su geografía procedural mediante semilla y sus aldeanos trabajan, pescan, construyen monumentos por Eras, evolucionan de rango, viajan entre aldeas conectadas por el Portal de Mundos y persisten toda su actividad en PostgreSQL. La aplicación, los archivos de despliegue, las prácticas y la batería de pruebas se mantienen en un único repositorio común (sin *boilerplate* separado):

**[mimove/edem2627-aldea](https://github.com/mimove/edem2627-aldea)**

1. [Práctica 1: despliegue local, mundo procedural por semilla y consultas manuales en PostgreSQL](https://github.com/mimove/edem2627-aldea/blob/main/docs/01-aldea-postgresql.md). Los datos se exploran con `psql` o DBeaver.
2. [Práctica 2: aldeas conectadas mediante una VM en VirtualBox](https://github.com/mimove/edem2627-aldea/blob/main/docs/02-aldeas-conectadas.md). Dos o más aldeas independientes intercambian habitantes por HTTP con persistencia idempotente en PostgreSQL y recuperación ante cortes de red.

Las prácticas no requieren entregas obligatorias. Quien quiera experimentar con o sin IA y compartir una mejora puede crear un fork y abrir una PR hacia `mimove/edem2627-aldea`; el profesor revisa e integra las mejores propuestas garantizando en CI que nada rompa el mundo ni el contrato SQL.

Para empezar, clona la aldea y sigue la primera práctica:

```bash
git clone https://github.com/mimove/edem2627-aldea.git
cd edem2627-aldea
docker compose up --build -d
```

La aplicación está disponible en `http://localhost:8000`. Los servicios usan FastAPI, Server-Sent Events (SSE) y PostgreSQL 17; el contrato común de cuatro tablas (`worlds`, `world_state`, `npcs`, `npc_events`), las tablas auxiliares de viaje (`travel_presence`, `travel_receipts`) y el código completo están en el repositorio de la aldea.
