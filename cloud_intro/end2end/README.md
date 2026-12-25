# E2E · La aldea compartida

El ejercicio E2E del módulo Cloud Almacenamiento parte de una aldea virtual autónoma: los aldeanos trabajan, construyen y generan datos en PostgreSQL. La aplicación, los archivos de despliegue, las prácticas y las pruebas se mantienen en un único repositorio:

**[mimove/edem2627-aldea](https://github.com/mimove/edem2627-aldea)**

1. [Práctica 1: despliegue local y consultas manuales en PostgreSQL](https://github.com/mimove/edem2627-aldea/blob/main/docs/01-aldea-postgresql.md). Los datos se exploran con `psql` o DBeaver.
2. [Práctica 2: aldeas conectadas mediante una VM](https://github.com/mimove/edem2627-aldea/blob/main/docs/02-aldeas-conectadas.md). Es una propuesta posterior: el viaje entre máquinas todavía no está implementado.

Las prácticas no requieren entregas. Quien quiera experimentar con IA y compartir una mejora puede crear un fork y abrir una PR; el profesor revisa e integra las propuestas. La CI comprueba funcionalidades existentes, aunque una ejecución verde no garantiza ausencia de errores.

Para empezar, clona la aldea y sigue la primera práctica:

```bash
git clone https://github.com/mimove/edem2627-aldea.git
cd edem2627-aldea
docker compose up --build -d
```

La aplicación está disponible en `http://localhost:8000`. Los servicios usan FastAPI, SSE y PostgreSQL; el esquema de cuatro tablas y el código están en el repositorio de la aldea.
