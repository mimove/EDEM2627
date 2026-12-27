# IaaS en tu equipo local

## Cómo crear una máquina virtual

1. Haz clic en `New` para crear una máquina virtual
   ![virtual_box_header](.images/vb1.png)

2. Selecciona estas opciones en la pestaña `Name and Operating System`:
   - Nombre: `local-cloud`
   - Selecciona la `ISO image` desde la carpeta de descargas
   - Selecciona `Skip unattended Installation`
    ![vm-config](.images/screen-1.png)
    ![vm-config-2](.images/screen-2.png)

3. Selecciona estas opciones en la pestaña `Hardware`
   - Memoria base: `2048 MB`
   - Procesadores: `2`
    ![vm-config-3](.images/screen-3.png)

4. Selecciona estas opciones en la pestaña `Hard Disk`
    - Tamaño del disco: `20 GB`
    ![vm-config-4](.images/screen-4.png)

5. Selecciona `Finish` y haz clic en la máquina virtual recién creada


## Configuración de Ubuntu Server

1. Haz clic en `Try or Install Ubuntu Server`
![ubuntu-server-1](.images/ubuntu-1.png)

2. Selecciona `Español` como idioma y pulsa Intro en las dos ventanas siguientes
![Captura de la configuración](.images/ubuntu-2.png)
![Captura de la configuración](.images/ubuntu-3.png)
![Captura de la configuración](.images/ubuntu-4.png)

3. Selecciona `Ubuntu Server` en la ventana de instalación y pulsa `Hecho` en las tres ventanas siguientes
![Captura de la configuración](.images/ubuntu-5.png)

4. Desplázate por la ventana `Storage layout` hasta seleccionar `Hecho`. Pulsa de nuevo `Hecho` en la ventana siguiente y `Continuar` en el aviso que aparece
![Captura de la configuración](.images/ubuntu-6.png)

5. En la ventana de configuración del perfil usa estos valores
   - Su nombre: `<edem-username>`
   - Nombre de tu servidor: `<edem-username>-vm`
   - Elija su nombre de usuario: `<edem-username>`
   - Elija su contraseña: una contraseña personal que puedas recordar
    ![Captura de la configuración](.images/ubuntu-7.png)

6. Omite la activación de `Ubuntu Pro`

7. Asegúrate de seleccionar `Instalar servidor OpenSSH`
![Captura de la configuración](.images/ubuntu-8.png)


8. En la selección de paquetes snap para servidor, elige `docker` y la versión `stable`
![Captura de la configuración](.images/ubuntu-9.png)
![Captura de la configuración](.images/ubuntu-10.png)
* En versiones recientes del instalador puede que el snap de Docker no esté disponible. En ese caso, omite este paso e instala Docker más adelante.
  
9. Cuando termine la instalación, pulsa `Reiniciar ahora`

10. Si aparece un mensaje `[FAILED]`, pulsa `ENTER`

11. Apaga la máquina virtual haciendo clic derecho sobre su nombre y seleccionando detener o apagar
![Captura de la configuración](.images/ubuntu-11.png)

12. Con la máquina virtual apagada, elige una de las configuraciones de red siguientes. **Empieza por la red privada host-only + NAT** si el puente Wi-Fi no es fiable. Permite a cada alumno conectar su portátil con su propia máquina virtual sin depender de los equipos de los demás. La opción de puente se puede probar después con el router del aula.

### Opción A: red privada host-only + NAT

Esta opción usa dos adaptadores virtuales: **host-only** conecta el portátil con su máquina virtual y **NAT** da salida a Internet a la máquina virtual a través del portátil. La red privada no conecta los portátiles de distintos alumnos. Se puede reutilizar la misma subred privada en cada portátil, siempre que no se solape con otra red de ese equipo.

1. En VirtualBox, abre **Tools → Network / Network Manager** y crea una red host-only con DHCP habilitado. En versiones recientes de macOS, usa **Host-Only Network**; la opción antigua **Host-Only Adapter** se conserva por compatibilidad. En Windows y Linux los nombres y ajustes DHCP pueden variar; usa la red o el adaptador host-only que ofrezca tu versión. Consulta la [guía de redes de VirtualBox](https://docs.oracle.com/en/virtualization/virtualbox/7.2/user/networkingdetails.html).
2. Con la máquina virtual **apagada**, abre **Settings → Network**. Conecta un adaptador a la red host-only y otro a **NAT**. Ambos deben estar habilitados y tener activada la opción **Cable Connected**. En la prueba con Mac y Ubuntu ARM, ambos usaban el tipo de adaptador `virtio`. Anota qué adaptador virtual y dirección MAC corresponden a cada red.
3. Inicia Ubuntu. En la máquina virtual, usa `ip -br addr` e `ip route` para identificar ambas interfaces. La interfaz host-only necesita una dirección en la misma subred que la interfaz host-only del portátil; NAT necesita su propia dirección y debe proporcionar la ruta por defecto (`default via ...`). Los nombres y direcciones varían según el equipo. En nuestra prueba con Mac, el portátil usaba `192.168.56.1`, la dirección host-only de la máquina virtual era `192.168.56.3` y NAT usaba `10.0.3.15`. Son ejemplos, no direcciones fijas.
4. Si una interfaz no tiene dirección IPv4, revisa la configuración actual con `sudo netplan get` y `sudo ls -l /etc/netplan/`. Es posible que un adaptador recién añadido aún no esté configurado. Habilita DHCP en ambas interfaces y desactiva las rutas proporcionadas por DHCP en la interfaz host-only para que NAT proporcione la ruta por defecto. El siguiente ejemplo muestra la **estructura** de la configuración: sustituye los nombres de ambas interfaces por los que devuelve `ip -br addr`, identificándolas por sus direcciones MAC en VirtualBox. No lo copies sin cambios sobre una configuración existente.

   ```yaml
   network:
     version: 2
     ethernets:
       HOST_ONLY_INTERFACE:
         dhcp4: true
         dhcp4-overrides:
           use-routes: false
       NAT_INTERFACE:
         dhcp4: true
   ```

   Netplan combina los archivos de `/etc/netplan/`: una dirección estática o ruta anterior puede seguir activa aunque otro archivo habilite DHCP. Conserva y revisa primero los archivos existentes; pide ayuda al profesor para adaptar o desactivar cualquier configuración incompatible. Desde la consola de la máquina virtual, crea un archivo nuevo solo si ese nombre no está en uso, por ejemplo `sudo nano /etc/netplan/90-class-lab.yaml`. Introduce la configuración adaptada, guarda y sal; después ejecuta `sudo chmod 600 /etc/netplan/90-class-lab.yaml`, `sudo netplan generate` para validarla y `sudo netplan apply`. Comprueba de nuevo ambas direcciones y la ruta por defecto. En nuestra prueba, la configuración anterior del puente se conservó con la extensión `.disabled` para poder recuperarla.
5. Busca la IP host-only del portátil en su configuración de red (`ifconfig` en macOS, `ipconfig` en Windows o `ip -br addr` en Linux). En macOS no tiene por qué ser `en0`, que suele ser la interfaz Wi-Fi. Desde el portátil ejecuta `ping -c 3 <vm-host-only-ip>`; desde la máquina virtual ejecuta `ping -c 3 <laptop-host-only-ip>` y `curl -I https://example.com`. En Windows usa `ping -n 3 <vm-host-only-ip>`. Un cortafuegos puede bloquear ping, así que prueba también SSH y los puertos de la aplicación si es necesario.
6. Conéctate desde el portátil con `ssh <username>@<vm-host-only-ip>`. Si SSH avisa de que la clave del servidor ha cambiado, comprueba la huella de la máquina virtual antes de actualizar `known_hosts`. Al conectar aldeas, usa la IP host-only de cada participante en `TRAVEL_PEERS` de la otra aplicación; esta conexión local no necesita redirección de puertos NAT. Las direcciones DHCP pueden cambiar: compruébalas de nuevo después de reiniciar. Si las aplicaciones se ejecutan en contenedores, prueba también la conexión desde cada contenedor.

La configuración host-only + NAT, el acceso a Internet y los viajes entre aldeas se probaron en **un Mac con VirtualBox 7.2 y Ubuntu ARM**. Una prueba breve no garantiza la estabilidad para toda una clase: valida otros sistemas operativos y realiza una prueba más prolongada antes de la sesión.

### Opción B: puente Wi-Fi

Conecta el portátil al **router Wi-Fi del aula**. Selecciona **`Bridged Adapter`** (`Adaptador puente`) en la pestaña `Network` de VirtualBox y elige tu adaptador Wi-Fi activo (por ejemplo, `en0: Wi-Fi` en macOS o la tarjeta Wi-Fi en Windows/Linux). En este primer ejercicio, cada alumno conecta su portátil a su propia máquina virtual:
![Captura de la configuración](.images/ubuntu-12.png)

Inicia la máquina virtual e inicia sesión.

Comprueba el nombre de la interfaz de red de la máquina virtual (por ejemplo, `enp0s3`, `enp0s8` o `enp0s1`), su dirección IPv4 y la puerta de enlace del router (`default via ...`) con:

```sh
ip -br addr
ip route
```
*(También puedes ejecutar `ifconfig` si `net-tools` está instalado:)*
![Captura de la configuración](.images/ubuntu-13.png)

**Comprueba las direcciones y la conectividad:**

   - Compara la IP del portátil con la de la máquina virtual (`ipconfig getifaddr en0` en macOS, `ipconfig` en PowerShell de Windows o `ip -br addr` en Linux). **Deben ser distintas**.
   - El profesor coordinará direcciones únicas teniendo en cuenta el rango DHCP del router. Una IP estática debe estar fuera del rango asignado automáticamente, salvo que la configuración del router garantice su reserva. Un ping sin respuesta no demuestra por sí solo que la dirección esté libre.
   - El puente Wi-Fi se comporta de forma diferente al puente por cable. Una IP fija evita cambios de dirección, pero **no** garantiza que el puente permanezca conectado; la duración de las concesiones DHCP varía. Consulta la [guía de redes de VirtualBox](https://docs.oracle.com/en/virtualization/virtualbox/7.2/user/networkingdetails.html).
   - Si ambos equipos reciben la misma IP o falla la conectividad, consulta al profesor antes de modificar la red. Revisa la configuración existente con `ip -br addr`, `ip route` y `sudo netplan get`. No sobrescribas Netplan sin comprobar sus archivos, interfaz, subred y puerta de enlace. Si hace falta un cambio, usa la consola de la máquina virtual y verifica la configuración resultante; [`netplan try`](https://netplan.readthedocs.io/en/stable-0.106/netplan-try/) permite probar y revertir cambios, pero revisa también los archivos antes de reiniciar.
   - Abre una terminal en el portátil y conéctate por SSH:
     ```sh
     ssh <username>@<your-vm-ip>
     ```
     Si SSH avisa de que la clave del servidor ha cambiado, comprueba la huella de la máquina virtual antes de actualizar `known_hosts`.
   - Comprueba la conexión en ambos sentidos. Un cortafuegos puede bloquear ping aunque la aplicación funcione, así que comprueba también el puerto TCP de la aplicación.


16. Para permitir el uso de Docker, copia y pega el siguiente comando en la terminal recién abierta

```sh
sudo chmod 777 /var/run/docker.sock
```

17. Si ejecutas `docker run hello-world`, deberías ver cómo se descarga y ejecuta la imagen hello-world en la máquina virtual.


Si no has podido instalar Docker durante la instalación de Ubuntu Server, puedes hacerlo ahora ejecutando los siguientes comandos en la terminal de la máquina virtual.

### Actualizar y preparar el sistema
```sh
sudo apt update && sudo apt upgrade -y
sudo apt install ca-certificates curl gnupg lsb-release -y
```

### Añadir la clave GPG oficial de Docker
```sh
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg
```


### Configurar el repositorio
```sh
echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
```

### Instalar Docker Engine
```sh
sudo apt update
sudo apt install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin -y
```

### Verificar la instalación
```sh
sudo docker run hello-world
```

### Ejecutar Docker sin sudo (opcional)
```sh
sudo usermod -aG docker $USER
newgrp docker
```
