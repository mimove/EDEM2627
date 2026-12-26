# IaaS in your local machine

## How to create a VM

1. First you need to click on `New` to create a new virtual machine
   ![virtual_box_header](.images/vb1.png)

2. Choose the following options in the `Name and Operating System` tab:
   - Name: `local-cloud`
   - Select the `ISO image` from your dowload folder
   - Select `Skip unattended Installation`
    ![vm-config](.images/screen-1.png)
    ![vm-config-2](.images/screen-2.png)

3. Choose the following options in the `Hardware` tab
   - Base Memory: `2048 MB`
   - Processors: `2`
    ![vm-config-3](.images/screen-3.png)

4. Choose the following options in the `Hard Disk` tab
    - Hard Disk Size: `20 GB`
    ![vm-config-4](.images/screen-4.png)

5. Select Finish and click over the newly created VM


## Configuration of your Ubuntu Server

1. Click on `Try or Install Ubuntu Server`
![ubuntu-server-1](.images/ubuntu-1.png)

2. Select `Español` as the language and press enter in the next 2 windows
![alt text](.images/ubuntu-2.png)
![alt text](.images/ubuntu-3.png)
![alt text](.images/ubuntu-4.png)

3. Select `Ubuntu Server` in the installation window and click `Hecho` in the next 3 windows
![alt text](.images/ubuntu-5.png)

4. Scroll down in the `Storage layout` window until you can select `Hecho` and click again `Hecho` in the next window and `Continuar` in the pop-up that appears
![alt text](.images/ubuntu-6.png)

5. In the `Profile Configuration` window use the following configuration
   - Su nombre: `<edem-username>`
   - Your servers name: `<edem-username>-vm`
   - Elija su nombre de usuario: `<edem-username>`
   - Elija su contraseña: `edem2526`
    ![alt text](.images/ubuntu-7.png)

6. Skip the use of `Ubuntu Pro`

7. Make sure you select `Instalar servidor OpenSSH`
![alt text](.images/ubuntu-8.png)


8. In the feature server snaps, select `docker` and the `stable` version
![alt text](.images/ubuntu-9.png)
![alt text](.images/ubuntu-10.png)
* On newer versions of the installer, there might not be a docker snap available. If that's the case, just skip this step and we will install docker later on
  
9. When everything is finished, click on `Reiniciar ahora`

10. If you seee a `[FAILED]` message, just press `ENTER`

11. Turn off the vm by righ-clicking on its name and the choose stop/power-off
![alt text](.images/ubuntu-11.png)

12. With the VM powered off, choose one of the network configurations below. **Start with the private host-only network + NAT** if Wi-Fi bridging is unreliable. It lets each student connect their laptop to their own VM; it does not depend on other students' machines. The bridged option can be tested later with the classroom router.

### Option A: private host-only network + NAT

This uses two virtual adapters: **host-only** connects the laptop and its VM, while **NAT** gives the VM outbound Internet access through the laptop. The private network does not connect different students' laptops. The same private subnet can be reused independently on each laptop, provided it does not overlap another network on that laptop.

1. In VirtualBox, open **Tools → Network / Network Manager** and create a host-only network with DHCP enabled. On recent macOS versions, use **Host-Only Network**; the older **Host-Only Adapter** option is for legacy support. On Windows and Linux the option names and DHCP settings may differ; use the host-only network or adapter offered by your version. See the [VirtualBox networking guide](https://docs.oracle.com/en/virtualization/virtualbox/7.2/user/networkingdetails.html).
2. With the VM **powered off**, open its **Settings → Network**. Attach one adapter to the host-only network and another to **NAT**. Both must be enabled and show **Cable Connected**. In the Mac/Ubuntu ARM test, both used the `virtio` adapter type. Record which virtual adapter and MAC address belong to each network.
3. Start Ubuntu. On the VM, use `ip -br addr` and `ip route` to identify both interfaces. The host-only interface needs an address on the same subnet as the laptop's host-only interface; NAT needs its own address and should provide the default route (`default via ...`). The names and addresses vary by machine. In our Mac test, the laptop was `192.168.56.1`, the VM's host-only address was `192.168.56.3`, and NAT used `10.0.3.15`. These are examples, not fixed addresses.
4. If an interface has no IPv4 address, inspect the current configuration with `sudo netplan get` and `sudo ls -l /etc/netplan/`. A newly added adapter may not yet be configured. Enable DHCP for both interfaces and disable DHCP-provided routes on the host-only interface so that NAT provides the default route. The example below shows the **shape** of the configuration: replace both interface names with the actual names from `ip -br addr`, matching their MAC addresses in VirtualBox. Do not copy it unchanged over existing settings.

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

   Netplan merges files in `/etc/netplan/`: an old static address or route can remain active even when another file enables DHCP. Preserve and inspect existing files first; ask the instructor to help adapt or disable any conflicting configuration. From the VM console, create a new file only if that filename is unused, for example `sudo nano /etc/netplan/90-class-lab.yaml`. Enter the adapted configuration, save and exit, then run `sudo chmod 600 /etc/netplan/90-class-lab.yaml`, `sudo netplan generate` to validate, and `sudo netplan apply`. Recheck both addresses and the default route. The old bridge configuration from our test was retained with a `.disabled` extension for recovery.
5. Find the host-only IP on your laptop in its network settings (`ifconfig` on macOS, `ipconfig` on Windows, or `ip -br addr` on Linux). In macOS it need not be `en0`, which is usually the Wi-Fi interface. From the laptop run `ping -c 3 <vm-host-only-ip>`; from the VM run `ping -c 3 <laptop-host-only-ip>` and `curl -I https://example.com`. On Windows use `ping -n 3 <vm-host-only-ip>`. A firewall can block ping, so also test SSH and application ports if needed.
6. Connect from the laptop with `ssh <username>@<vm-host-only-ip>`. If SSH reports a changed host key, verify the VM's fingerprint before updating `known_hosts`. When connecting villages later, use the host-only IP of each participant in the other application's `TRAVEL_PEERS`; NAT port forwarding is not required for this local path. DHCP addresses can change, so check them again after a restart. If applications run in containers, test the connection from each application container as well.

The host-only + NAT setup, Internet access and village travel were tested on **one Mac with VirtualBox 7.2 and Ubuntu ARM**. A short test is not proof of stability for a full class: validate other laptop operating systems and run a longer pilot before the lesson.

### Option B: bridged Wi-Fi

Connect your laptop to the **classroom Wi-Fi router**. Select **`Bridged Adapter`** (`Adaptador puente`) in the VirtualBox `Network` tab and pick your active Wi-Fi adapter (e.g., `en0: Wi-Fi` on macOS or your Wi-Fi card on Windows/Linux). In this first exercise, each student connects their laptop to their own VM:
![alt text](.images/ubuntu-12.png)

Start the VM and log in.

Check your VM's network interface name (such as `enp0s3`, `enp0s8`, or `enp0s1`), its IPv4 address and the router gateway (`default via ...`) by running:

```sh
ip -br addr
ip route
```
*(You can also run `ifconfig` if `net-tools` is installed:)*
![alt text](.images/ubuntu-13.png)

**Check addressing and connectivity:**

   - Compare your laptop's IP with the VM's IP (`ipconfig getifaddr en0` on macOS, `ipconfig` on Windows PowerShell, or `ip -br addr` on Linux). They **must be different**.
   - The instructor will coordinate unique addresses with the router's DHCP range. A static IP must be outside the automatically assigned range unless the router configuration guarantees it is reserved. A failed ping alone does not prove that an address is free.
   - Wi-Fi bridging behaves differently from wired bridging. A fixed IP prevents an address change, but does **not** guarantee the bridge will remain connected; DHCP lease durations vary. Consult the [VirtualBox networking guide](https://docs.oracle.com/en/virtualization/virtualbox/7.2/user/networkingdetails.html).
   - If the two machines receive the same IP or connectivity fails, ask the instructor before changing the network. Inspect the existing configuration with `ip -br addr`, `ip route` and `sudo netplan get`. Do not overwrite Netplan without checking its existing files, interface, subnet and gateway. If a change is needed, use the VM console and verify the resulting configuration; [`netplan try`](https://netplan.readthedocs.io/en/stable-0.106/netplan-try/) can test and revert changes, but also check the files before rebooting.
   - Open a terminal on your laptop and connect via SSH:
     ```sh
     ssh <username>@<your-vm-ip>
     ```
     If SSH reports a changed host key, verify the VM's fingerprint before updating `known_hosts`.
   - Test both directions. A firewall may block ping even when an application works, so also check the application's TCP port.


16. To allow the use of docker copy and paste the following command in your newly open terminal

```sh
sudo chmod 777 /var/run/docker.sock
```

17. Now if you run `docker run hello-world` you should see the hello-world image being dowloaded and run in your vm


If you haven't been able to install docker during the installation of the ubuntu server, you can do it now by running the following commands in your vm terminal

### Update and Prepare your system
```sh
sudo apt update && sudo apt upgrade -y
sudo apt install ca-certificates curl gnupg lsb-release -y
```

### Add Docker's official GPG key
```sh
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg
```


### Set Up the Repository
```sh
echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
```

### Install Docker Engine
```sh
sudo apt update
sudo apt install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin -y
```

### Verify the installation
```sh
sudo docker run hello-world
```

### Run Docker without sudo (optional)
```sh
sudo usermod -aG docker $USER
newgrp docker
```
