# 2 · Aldea local y aldea en Google Cloud por red privada

## Objetivo y estado

Ejecutar dos aldeas independientes: una en tu ordenador y otra en Compute Engine. Cada una tiene su aplicación, su `world_id` y su PostgreSQL. La implementación actual de [edem2627-aldea](https://github.com/mimove/edem2627-aldea) permite configurar destinos y viajar; la práctica de VirtualBox explica su comportamiento y las tablas de viaje.

**Esta topología con GCP y Tailscale es una propuesta para validar:** todavía no se ha probado de extremo a extremo con las VM de clase, Docker Desktop/Colima y la red de EDEM. Si un paso falla, detente y diagnostícalo; no se ha demostrado que baste con cambiar un firewall. No se modifican aquí las redes o recursos existentes del profesor.

```text
Aplicación local ── HTTP dentro de red privada cifrada ── Aplicación GCP
PostgreSQL local                                        PostgreSQL de GCP
       └── cada servidor permanece en su propia máquina ──┘
```

La aplicación usa HTTP y el token compartido `TRAVEL_TOKEN` para viajes: **el token no cifra HTTP** y la interfaz web no tiene inicio de sesión. Como alternativa para el laboratorio proponemos [Tailscale](https://tailscale.com/docs/install/cloud/gce), una red privada superpuesta que cifra el tráfico entre dispositivos. Requiere que el profesor o alumno disponga de una cuenta/tailnet autorizada y permisos para incorporar y limitar los dispositivos; confirma sus condiciones antes de usarla en clase. También podrían utilizarse otra VPN o túneles aprobados por el curso, pero deben proporcionar conectividad bidireccional cifrada equivalente.

> No abras 8000, 18000 ni PostgreSQL 5432 a Internet. La regla de Mario del ejercicio anterior **no sirve** para la aldea. No uses Tailscale Funnel, que publica servicios en Internet.

## 1. Preparar las dos máquinas

- Completa la [práctica local](https://github.com/mimove/edem2627-aldea/blob/main/docs/01-aldea-postgresql.md) y conserva la configuración y el volumen existentes. El identificador de tu aldea es `world.world_id` en `http://localhost:8000/api/state`.
- Crea la VM y Docker siguiendo [Compute Engine y Docker](01-compute-engine-docker.md). Conecta por SSH y confirma que está en el proyecto correcto.
- En el ordenador y en la VM instala Tailscale siguiendo sus guías para [tu sistema](https://tailscale.com/download) y [Linux](https://tailscale.com/docs/install/linux). Si en macOS `tailscale` no está en el PATH, sigue las instrucciones oficiales de [CLI en macOS](https://tailscale.com/docs/reference/tailscale-cli?tab=macos). En Windows, usa la CLI de Tailscale y ejecuta los comandos de terminal equivalentes en PowerShell. Inicia sesión en **la misma tailnet autorizada** y comprueba que ambos dispositivos aparecen conectados. El administrador debe limitar el acceso a los dispositivos de la pareja: las políticas predeterminadas de una tailnet pueden permitir más accesos de los deseados. No compartas la interfaz ni las credenciales con toda la clase por defecto. Antes de una clase completa, el profesor debe comprobar disponibilidad, límites de dispositivos y condiciones del servicio para todas las parejas.
- Anota la IPv4 Tailscale de **cada máquina** (`tailscale ip -4` si tienes la CLI; en macOS también puedes verla en la aplicación). No es necesariamente la IP de la VPC, la IP pública ni la de VirtualBox.

## 2. Generar la aldea de GCP

En la **VM de GCP**:

```bash
git clone https://github.com/mimove/edem2627-aldea.git
cd edem2627-aldea
python3 tools/create_world.py --world-id aldea-gcp --name "Aldea de GCP" --seed clase-gcp --output world-local.json
```

Usa un `world_id` distinto al de todos los participantes. Cambia la semilla para obtener otro mapa. El generador no sobrescribe un archivo existente; **no cambies la identidad ni el archivo de un mundo que ya tiene datos**. Para una instalación nueva, configura una contraseña PostgreSQL de desarrollo distinta y suficientemente larga; usa solo caracteres hexadecimales para evitar problemas de interpretación en la URL de conexión. PostgreSQL permanece en el propio host y no se publica al exterior.

Genera dos valores independientes en una máquina de confianza:

```bash
python3 -c 'import secrets; print(secrets.token_hex(32))'
```

Ejecuta el comando dos veces: el primer valor será el token de viaje compartido y el segundo, la contraseña de PostgreSQL **solo de la nueva VM**. No compartas el segundo valor entre máquinas. No pegues ninguno en el repositorio ni en capturas; transfiere el token por un canal privado.

En la VM, crea `.env` con permisos restrictivos, **solo si no existe**, y complétalo con un editor:

```bash
umask 077
if [ ! -e .env ]; then touch .env; fi
chmod 600 .env
```

En `.env` de **GCP**, adapta los valores. `aldea-local` debe ser el `world_id` real del ordenador; `100.X.Y.Z` es la IPv4 Tailscale real del ordenador, no un valor literal:

```dotenv
WORLD_FILE=./world-local.json
POSTGRES_PASSWORD=PEGA_AQUI_EL_VALOR_HEX_DE_LA_BD_DE_GCP
TRAVEL_TOKEN=PEGA_AQUI_EL_TOKEN_DE_VIAJE
TRAVEL_PEERS={"aldea-local":"http://100.X.Y.Z:18000"}
```

En `.env` del **ordenador**, conserva `WORLD_FILE`, contraseña y demás valores existentes; añade o actualiza solo las variables de viaje con el mismo token y la IPv4 Tailscale de GCP:

```dotenv
TRAVEL_TOKEN=PEGA_AQUI_EL_MISMO_TOKEN_DE_VIAJE
TRAVEL_PEERS={"aldea-gcp":"http://100.A.B.C:18000"}
```

Si ya hay destinos en `TRAVEL_PEERS`, incorpóralos al mismo objeto JSON sin perderlos y actualiza también sus configuraciones. Cada `world_id` debe apuntar a la máquina correcta. Los dos archivos `.env` y `world-local.json` están ignorados por Git. En un volumen PostgreSQL existente, cambiar `POSTGRES_PASSWORD` en `.env` **no cambia automáticamente** la contraseña de la base ya creada: no alteres la configuración de una partida existente sin un plan de migración.

## 3. Escuchar solo en localhost y compartir dentro de la tailnet

El Compose actual publica `8000:8000` en todas las interfaces. Para esta práctica debe sustituirse, no añadirse otro mapeo. En **cada máquina**, crea fuera del repositorio un archivo `~/.config/edem-aldea/compose-loopback.yml` con:

```yaml
services:
  app:
    ports: !override
      - "127.0.0.1:8000:8000"
```

`!override` requiere Docker Compose **2.24.4 o posterior**. Usa Docker Engine **28.0.0 o posterior**: en versiones anteriores, equipos del mismo segmento de red podían acceder a puertos publicados en localhost. Verifica cliente y servidor con `docker version`. Consulta [cómo se combinan archivos Compose](https://docs.docker.com/reference/compose-file/merge/). El PostgreSQL del Compose ya está ligado a `127.0.0.1:5432`.

Desde la carpeta `edem2627-aldea` de **cada máquina**, usa los dos archivos. En Linux, si Docker requiere `sudo`, antepón `sudo` a cada comando. Si ya tenías una partida o un override propio, incorpora este cambio a esa configuración **sin sustituir su volumen ni cambiar su nombre de proyecto**; no ejecutes estos comandos a ciegas sobre una instalación existente.

```bash
docker compose -f docker-compose.yml -f "$HOME/.config/edem-aldea/compose-loopback.yml" config --format json | python3 -c 'import json,sys; d=json.load(sys.stdin); print("Puertos de app:", d["services"]["app"]["ports"]); print("Puertos de db:", d["services"]["db"]["ports"])'
docker compose -f docker-compose.yml -f "$HOME/.config/edem-aldea/compose-loopback.yml" up -d --build
docker compose -f docker-compose.yml -f "$HOME/.config/edem-aldea/compose-loopback.yml" ps
```

Antes de arrancar, confirma que la salida de `config` tiene **solo** `127.0.0.1` para 8000 y 5432; si también aparece `0.0.0.0`, detente. El comando filtra la salida para no mostrar variables ni tokens. La aldea debe responder en cada host a `curl http://127.0.0.1:8000/api/state` y mostrar `postgres`.

En **cada host**, comprueba primero `tailscale serve status` y que no usas ya el puerto 18000. Luego configura un redireccionamiento TCP privado hacia el puerto local:

```bash
tailscale serve --bg --tcp=18000 tcp://127.0.0.1:8000
tailscale serve status
```

En Linux usa `sudo` si tu instalación lo solicita. [Tailscale Serve TCP](https://tailscale.com/docs/reference/tailscale-cli/serve#use-a-tcp-forwarder) comparte ese puerto dentro de la tailnet, no mediante Funnel. El tramo entre dispositivos va cifrado por Tailscale; el salto entre Serve y la app es HTTP local. La interfaz sigue siendo accesible para quienes autoricen las reglas de la tailnet, así que usa solo mundos de prueba.

## 4. Comprobar conectividad y viajar

Desde el **ordenador**, sustituye la IP de la VM:

```bash
curl --fail --max-time 5 http://100.A.B.C:18000/api/state
```

Desde **GCP**, sustituye la IP del ordenador:

```bash
curl --fail --max-time 5 http://100.X.Y.Z:18000/api/state
```

Comprueba que ambos devuelven un `world.world_id` diferente y `state.db_mode` igual a `postgres`. No basta que el **host** conecte: la petición de viaje sale del contenedor `app`. Desde el repositorio, con los mismos archivos Compose, verifica también los destinos desde **cada contenedor**:

```bash
docker compose -f docker-compose.yml -f "$HOME/.config/edem-aldea/compose-loopback.yml" exec -T app python -c 'import json,os,urllib.request; peers=json.loads(os.environ["TRAVEL_PEERS"]); [(print(k, json.load(urllib.request.urlopen(v.rstrip("/")+"/api/state", timeout=5))["world"]["world_id"])) for k,v in peers.items()]'
```

Cada clave impresa debe coincidir con el `world_id` devuelto. Si no conecta, revisa `tailscale status`, `tailscale serve status`, permisos de la tailnet, rutas, firewall del host y logs. Docker y el filtrado de Tailscale pueden interferir; consulta el [diagnóstico oficial](https://tailscale.com/docs/reference/messages/client/docker-stateful-filtering). No desactives protecciones ni publiques el puerto para forzar la prueba. En macOS con Docker Desktop/Colima y en redes de clase esta ruta desde el contenedor necesita una validación específica.

Cuando ambas comprobaciones funcionen, abre cada aldea mediante su propio `localhost` o desde la tailnet autorizada, selecciona un aldeano y utiliza el **Portal de Mundos** para viajar y volver. Observa su identidad de origen y los eventos. Sigue la [práctica de viajes](https://github.com/mimove/edem2627-aldea/blob/main/docs/02-aldeas-conectadas.md) para consultar `travel_presence`, `travel_receipts` y probar una desconexión. No expongas PostgreSQL ni conectes una aplicación directamente a la base de otra.

## 5. Añadir una VM de VirtualBox (opcional)

La red host-only de VirtualBox conecta la VM con su anfitrión, no automáticamente con GCP. Para que la VM participe en esta propuesta, dale salida a Internet mediante NAT, instala y autoriza Tailscale **también dentro de esa VM** y repite la configuración de localhost + Serve. Necesita su propia IP Tailscale, `world_id`, archivo de mundo, PostgreSQL y el mismo token de viaje del grupo. Añade a `TRAVEL_PEERS` **de las tres aldeas** los identificadores y URLs de las otras dos; recrea solo las aplicaciones afectadas conservando cada volumen. Comprueba el acceso desde cada contenedor a cada destino antes de viajar. Una sola prueba de red no demuestra estabilidad durante toda una clase.

## 6. Cerrar la práctica

Para retirar únicamente el Serve creado en cada equipo:

```bash
tailscale serve --tcp=18000 off
```

Comprueba `tailscale serve status`; no uses `tailscale serve reset` si hay otros servicios configurados. Detén la VM de GCP cuando no se utilice y revisa recursos facturables. No ejecutes `docker compose down -v` salvo que quieras eliminar deliberadamente la base de esa instalación.

No hay entregas obligatorias. Como comprobación personal, explica la diferencia entre red VPC, IP pública, red privada cifrada, puerto publicado y el PostgreSQL de cada aldea.
