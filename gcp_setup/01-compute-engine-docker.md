# 1 · Compute Engine, Docker y Super Mario

## Objetivo y requisitos

Crear una VM Linux en Compute Engine, conectarse, instalar Docker y ejecutar la imagen `pengbai/docker-supermario`. Compararemos la regla de entrada de la VPC con un security group de EC2. La imagen es de terceros: revisa su procedencia y disponibilidad antes de usarla; no forma parte del repositorio de EDEM.

Necesitas un proyecto de Google Cloud con facturación habilitada, permisos para Compute Engine y reglas de firewall, y la API de Compute Engine activada. Consulta primero el presupuesto y los límites del curso. Las VM, discos, direcciones IP y tráfico pueden generar costes; no presupongas que Madrid ni el tamaño elegido son gratuitos. Una alerta de presupuesto informa, pero no detiene los recursos automáticamente. Al terminar, revisa qué recursos siguen cobrando. [Crear una VM en Compute Engine](https://docs.cloud.google.com/compute/docs/create-linux-vm-instance).

## Instalar y configurar Google Cloud CLI

Instala la CLI **en tu ordenador**, desde donde gestionarás Google Cloud y podrás conectarte a la VM. Cloud Shell ya incluye `gcloud`, pero para esta práctica lo instalaremos localmente. Si ya lo tienes, comprueba la versión con `gcloud version` y pasa a la configuración inicial.

### macOS

Si tienes [Homebrew](https://brew.sh/), abre Terminal y ejecuta:

```bash
brew update
brew install --cask gcloud-cli
```

Si no usas Homebrew, sigue la instalación para macOS de la [guía oficial](https://docs.cloud.google.com/sdk/docs/install-sdk): descarga el paquete para tu procesador (Apple silicon o Intel), descomprímelo y ejecuta `./google-cloud-sdk/install.sh`. Acepta añadir la CLI al `PATH` y abre una terminal nueva. Puedes consultar tu arquitectura con `uname -m` (`arm64` para Apple silicon y `x86_64` para Intel).

### Windows

1. Descarga el instalador desde la sección **Windows** de la [guía oficial de instalación](https://docs.cloud.google.com/sdk/docs/install-sdk).
2. Ejecuta el instalador de Google y sigue sus pasos. Puedes mantener la opción de instalar Python incluida.
3. Abre PowerShell o la terminal de Google Cloud CLI cuando termine la instalación.

### Linux (Ubuntu o Debian)

En una instalación nueva, añade el repositorio oficial e instala la CLI en la terminal de tu ordenador:

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates gnupg curl
curl -fsSL https://packages.cloud.google.com/apt/doc/apt-key.gpg | sudo gpg --dearmor -o /usr/share/keyrings/cloud.google.gpg
echo "deb [signed-by=/usr/share/keyrings/cloud.google.gpg] https://packages.cloud.google.com/apt cloud-sdk main" | sudo tee /etc/apt/sources.list.d/google-cloud-sdk.list
sudo apt-get update
sudo apt-get install -y google-cloud-cli
```

Si ya tenías configurado el repositorio o la clave, revisa la [guía oficial para Linux](https://docs.cloud.google.com/sdk/docs/install-sdk) antes de repetir estos pasos. Para otras distribuciones, usa sus instrucciones en esa misma guía.

### Iniciar sesión y elegir proyecto

En una terminal nueva, comprueba la instalación e inicia el asistente:

```bash
gcloud version
gcloud init
```

El asistente abre el navegador para que inicies sesión con la cuenta del curso. Selecciona el proyecto indicado por el profesor y, si te lo solicita, la región o zona que corresponda. Para revisar la cuenta y el proyecto seleccionados:

```bash
gcloud auth list
gcloud config list
```

Si necesitas cambiar de proyecto, sustituye el marcador por el **ID del proyecto**, no por su nombre visible:

```bash
gcloud config set project ID_DEL_PROYECTO
```

Si `gcloud` no se reconoce, cierra y abre la terminal; en macOS o Linux comprueba que el instalador añadió la CLI al `PATH`. Consulta la [guía de inicialización](https://docs.cloud.google.com/sdk/docs/initialize) si necesitas configurar el acceso desde un equipo sin navegador.

## Crear la VM desde la consola

1. En [Google Cloud Console](https://console.cloud.google.com/), selecciona el proyecto correcto y activa **Compute Engine API** si hace falta.
2. En **Compute Engine → Instancias de VM → Crear instancia**, ponle un nombre, por ejemplo `edem-gcp`.
3. Selecciona la región y zona indicadas en clase. Por ejemplo, puedes usar `europe-southwest1` (Madrid); confirma disponibilidad y costes en tu proyecto.
4. Elige una máquina **E2 x86-64**; `e2-medium` puede ser un punto de partida para Docker y PostgreSQL. Ajusta CPU, memoria y disco a las necesidades y cuotas del proyecto. La imagen de Super Mario referenciada publica `linux/amd64`; no presupongas que funciona en ARM sin emulación.
5. En disco de arranque elige **Ubuntu 24.04 LTS** y un tamaño suficiente para el sistema y las imágenes. Conserva los demás ajustes definidos por el profesor.
6. En red, identifica la VPC y subred. Para la prueba pública opcional de Mario, añade la etiqueta de red `mario-demo`; no marques **Permitir tráfico HTTP/HTTPS** indiscriminadamente, pues esas opciones crean reglas para 80/443, no para el puerto 8600.
7. Concede únicamente los permisos de servicio necesarios para la práctica. No descargues claves de cuenta de servicio. Crea la instancia y espera a que esté activa.

Anota nombre, zona, VPC, IP interna e IP externa si existe. La IP externa puede cambiar. SSH desde la consola o mediante `gcloud compute ssh` requiere que IAM, la política del proyecto y las reglas de red permitan el método elegido; sigue la [guía oficial de conexión](https://cloud.google.com/compute/docs/connect/standard-ssh). Si la VM no tiene IP externa, utiliza el método privado/IAP autorizado por el curso.

Para conectarte desde la terminal de tu ordenador con la CLI, sustituye los marcadores por el nombre y la zona de tu VM:

```bash
gcloud compute ssh NOMBRE_DE_LA_VM --zone ZONA_DE_LA_VM
```

La primera conexión puede pedirte crear una clave SSH y configurar el acceso, según la política del proyecto. Si usas IAP, sigue el método autorizado para la clase.

## Instalar Docker Engine y Compose

Dentro de la VM Ubuntu, sigue la [instalación oficial para Ubuntu](https://docs.docker.com/engine/install/ubuntu/). En una VM nueva, estos comandos configuran el repositorio oficial e instalan Engine y el complemento Compose:

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git python3
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
sudo tee /etc/apt/sources.list.d/docker.sources > /dev/null <<EOF_DOCKER
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF_DOCKER
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo docker version
sudo docker compose version
sudo docker run --rm hello-world
```

Si la máquina ya tiene Docker, revisa primero su instalación y evita sustituir paquetes sin comprobar las consecuencias. En esta guía se usa `sudo docker`; pertenecer al grupo `docker` equivale a disponer de privilegios de administrador. No cambies los permisos de `/var/run/docker.sock` a `777`.

## Ejecutar la imagen de Super Mario

En la VM:

```bash
sudo docker run -d --name mario-demo -p 8600:8080 pengbai/docker-supermario
sudo docker ps
sudo docker logs --tail=30 mario-demo
curl -I http://127.0.0.1:8600/
```

`8600` es el puerto del **host** y `8080` el del **contenedor**. Si `curl` local funciona y desde el portátil no, investiga la ruta y la regla de entrada antes de cambiar nada. El contenedor publica el puerto en las interfaces del host: Docker puede gestionar reglas del firewall local, por lo que no basta asumir que UFW lo bloqueará.

### Prueba de firewall de VPC

1. Desde el navegador del portátil prueba `http://IP_EXTERNA_DE_LA_VM:8600`. **Un fallo no demuestra por sí solo** que sea el firewall: comprueba también IP, contenedor, puerto, ruta y otras reglas existentes.
2. Si el profesor autoriza la prueba pública y la VM tiene IP externa, en **VPC network → Firewall → Crear regla** selecciona la **misma VPC**, dirección **entrada**, acción **permitir**, destino por etiqueta `mario-demo`, origen IPv4 la **IP pública de salida de tu portátil en formato `/32`**, protocolo TCP y puerto `8600`. La IP pública de salida puede ser la de una VPN o del router y puede cambiar.
3. Comprueba en la VM que tiene la etiqueta, que la regla efectiva se aplica y que no existe otra regla o política de mayor prioridad que bloquee el acceso. Prueba de nuevo desde el portátil `http://IP_EXTERNA_DE_LA_VM:8600`.
4. Al terminar elimina la regla de prueba o retírala de la VM. Si tu red/proyecto no permite la prueba pública, utiliza un túnel SSH aprobado y accede por `localhost`; no abras el puerto a todo Internet para resolver el ejercicio.

La [documentación de reglas de firewall de GCP](https://docs.cloud.google.com/firewall/docs/using-firewalls) explica destinos, orígenes y prioridad. Esta prueba solo afecta a Mario: **no utilices esta regla para publicar la aldea, su API de viajes o PostgreSQL**.

Para parar y retirar el contenedor de demostración:

```bash
sudo docker stop mario-demo
sudo docker rm mario-demo
```

Cuando termines todas las prácticas, detén la VM si no la usas y revisa los costes de sus discos e IP. Si decides eliminarla, comprueba antes qué datos y discos quieres conservar. [Parar y suspender VMs](https://docs.cloud.google.com/compute/docs/instances/suspend-stop-reset-instances-overview).

**Sin entregas:** practica y responde para ti: ¿qué diferencias hay entre puerto de contenedor, puerto publicado y regla de firewall de VPC?
