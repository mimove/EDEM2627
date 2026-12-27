# Cloud Introduction and Storage (2026-2027)

Ejercicios de los módulos de **Cloud Introduction** y **Storage** (GCP) del Máster en Big Data & Cloud de EDEM (8ª edición, 2026-2027).

## Google Cloud

Las [prácticas de Google Cloud](./gcp_setup/README.md) incluyen:

1. [Compute Engine, Docker y Super Mario](./gcp_setup/01-compute-engine-docker.md): instala y configura Google Cloud CLI, crea una máquina virtual, instala Docker y ejecuta el videojuego. También aprenderás a comprobar las reglas de firewall de la VPC.
2. [Aldea en Google Cloud](./gcp_setup/02-aldea-gcp-red-privada.md): despliega otra aldea y estudia cómo conectarla con la del ordenador; también puedes añadir una aldea en VirtualBox.

## Estructura

**[cloud_intro](./cloud_intro/)**
- [local_cloud](./cloud_intro/local_cloud/): Uso de VirtualBox para simular localmente conceptos Cloud (IaaS y PaaS).
- [end2end](./cloud_intro/end2end/): Ejercicio end2end basado en el mundo virtual compartido **[mimove/edem2627-aldea](https://github.com/mimove/edem2627-aldea)**. La [primera práctica](https://github.com/mimove/edem2627-aldea/blob/main/docs/01-aldea-postgresql.md) genera una aldea procedural y explora PostgreSQL manualmente; la [segunda práctica](https://github.com/mimove/edem2627-aldea/blob/main/docs/02-aldeas-conectadas.md) conecta aldeas independientes entre el ordenador y una VM en VirtualBox para enviar habitantes entre mundos y comprobar su tolerancia a cortes de red.
