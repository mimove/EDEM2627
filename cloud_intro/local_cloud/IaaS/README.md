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

12. Connect your laptop to the **classroom Wi-Fi router** (university Wi-Fi isolates clients, and `NAT` cannot be used because both your laptop and your classmates' machines need direct LAN access to the VM). Then select **`Bridged Adapter`** (`Adaptador puente`) in the VirtualBox `Network` tab and pick your active Wi-Fi adapter (e.g., `en0: Wi-Fi` on macOS or your Wi-Fi card on Windows/Linux):
![alt text](.images/ubuntu-12.png)

13. Start the VM and log in.

14. Check your VM's network interface name (such as `enp0s3`, `enp0s8`, or `enp0s1`), its IPv4 address (`192.168.1.xxx`), and the router gateway (`default via ...`) by running:

```sh
ip -br addr
ip route
```
*(You can also run `ifconfig` if `net-tools` is installed:)*
![alt text](.images/ubuntu-13.png)

15. **Important — Prevent Wi-Fi Bridged IP conflicts and DHCP drops:**

> **Why this matters on Wi-Fi:** In `Bridged Adapter` mode over Wi-Fi, VirtualBox sends frames using your laptop's physical Wi-Fi MAC address. Because of this, the router's DHCP server often assigns the VM **the exact same IP as your laptop** (blocking SSH) or resets/drops the VM's IP every ~60 minutes when the DHCP lease renews.

   - **a) Compare your laptop's IP with the VM's IP** (`ipconfig getifaddr en0` on macOS, `ipconfig` on Windows PowerShell, or `ip -br addr` on Linux). They **must be different**.
   - **b) If the VM got the SAME IP as your laptop (or no IPv4 yet):** assign a temporary free IP on the classroom router (coordinate your IP number with the instructor, e.g. `192.168.1.XXX`, and replace `enp0s8` if `ip -br addr` showed another interface name such as `enp0s3` or `enp0s1`):
     ```sh
     sudo ip addr replace 192.168.1.XXX/24 dev enp0s8
     sudo ip route replace default via 192.168.1.1 dev enp0s8
     ```
     *(Do not stop here: `ip addr` is temporary and will be wiped on the next DHCP renewal or reboot. Lock it permanently via SSH in step d!)*
   - **c) Open a terminal on your laptop** (where copy & paste works) and connect via SSH:
     ```sh
     ssh <username>@192.168.1.<your-vm-ip>
     ```
     For example:
     ```sh
     ssh mimove@192.168.1.143
     ```
     *(Tip: if SSH warns `REMOTE HOST IDENTIFICATION HAS CHANGED` from an earlier IP collision, run `ssh-keygen -R 192.168.1.<your-vm-ip>` on your laptop first.)*
   - **d) Lock your VM's IP permanently with Netplan (`dhcp4: false`):** once inside the SSH session on your VM, run this **single-line command** (replace `192.168.1.XXX` with your VM's unique IP and `192.168.1.1` with the classroom router's gateway IP if different). It auto-detects the VM's Ethernet interface, disables DHCP so the IP never drops again, and prints the active configuration:
     ```sh
     VM_IP="192.168.1.XXX"; GW="192.168.1.1"; IFACE=$(ip -br link | awk '$1 ~ /^en/ {print $1; exit}'); printf 'network:\n  version: 2\n  ethernets:\n    %s:\n      dhcp4: false\n      addresses: [%s/24]\n      routes:\n        - to: default\n          via: %s\n      nameservers:\n        addresses: [1.1.1.1, 8.8.8.8]\n' "$IFACE" "$VM_IP" "$GW" | sudo tee /etc/netplan/99-edem-static.yaml && sudo chmod 600 /etc/netplan/99-edem-static.yaml && sudo netplan apply && ip -br addr show "$IFACE"
     ```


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