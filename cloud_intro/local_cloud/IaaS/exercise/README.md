# Crear una página web sencilla con Nginx

## Pasos a seguir

Estos pasos permiten crear una página web en la máquina virtual y acceder a ella desde el equipo anfitrión.


1. Instala Nginx con el siguiente comando `sudo apt install nginx -y`
2. Una vez instalado, inicia el servicio Nginx y activa su inicio automático
    ```sh
    sudo systemctl start nginx
    sudo systemctl enable nginx
    ```
3. Comprueba su estado con `sudo systemctl status nginx`


Ahora que el servidor está preparado, crearemos una página web sencilla.

1. Accede a la carpeta HTML con `cd /var/www/html`
2. Ejecuta `sudo vim index.html`
3. Copia el siguiente código dentro del archivo (puedes modificar el texto si quieres)
   ```html
    <!DOCTYPE html>
    <html>
    <head>
        <title>¡Bienvenido a Nginx!</title>
    </head>
    <body>
        <h1>¡Hola, mundo!</h1>
        <p>Esta es una página web básica servida por Nginx en tu máquina virtual</p>
    </body>
    </html>
    ````
4. Guarda los cambios escribiendo `:wq!`
5. Abre un navegador e introduce la dirección IP de la máquina virtual. Deberías ver una página como esta:
![Página web básica en Nginx](.images/image.png)



## Ejercicio adicional

Para mejorar la página, podemos añadir estilos CSS y un botón con JavaScript.

Sigue estos pasos:

1. Sustituye el contenido de `index.html` por lo siguiente
   ```html
    <!DOCTYPE html>
    <html lang="es">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Bienvenido a mi servidor web</title>
        <link rel="stylesheet" href="css/style.css">
    </head>
    <body>
        <header>
            <h1>Bienvenido al servidor web de mi máquina virtual</h1>
        </header>
        <section>
            <h2>Acerca de este servidor</h2>
            <p>Esta página se sirve con Apache/Nginx desde una máquina virtual Ubuntu Server.</p>
            <p>Muestra la configuración básica de un servidor web y el alojamiento de páginas.</p>
        </section>
        <footer>
            <p>&copy; 2025 Mi servidor web</p>
        </footer>
    </body>
    </html>
    ```

2. Crea una carpeta llamada `css` ejecutando `sudo mkdir /var/www/html/css`
3. Copia el siguiente contenido en un archivo llamado `style.css` dentro de `/var/www/html/css`
   ```css
    body {
        font-family: Arial, sans-serif;
        margin: 0;
        padding: 0;
        background-color: #f4f4f9;
        color: #333;
    }
    header {
        background: #4CAF50;
        color: white;
        padding: 1rem 0;
        text-align: center;
    }
    section {
        margin: 2rem;
        padding: 1rem;
        background: white;
        box-shadow: 0 4px 8px rgba(0, 0, 0, 0.1);
        border-radius: 8px;
    }
    footer {
        text-align: center;
        padding: 1rem;
        background: #222;
        color: white;
        margin-top: 2rem;
    }
    ```
    Esto cambiará el estilo de las tres secciones de la página web.

4. Crea una carpeta llamada `js` ejecutando `sudo mkdir /var/www/html/js`
5. Copia el siguiente contenido en un archivo llamado `script.js` dentro de la carpeta recién creada
   ```js
    document.addEventListener("DOMContentLoaded", () => {
        const button = document.createElement("button");
        button.textContent = "¡Púlsame!";
        button.style.padding = "10px 20px";
        button.style.fontSize = "16px";
        button.addEventListener("click", () => {
            alert("¡Hola, mundo!");
        });
        document.body.appendChild(button);
    });
    ```
6. Este ejemplo de JavaScript añade un botón a la página. Modifica el HTML y añade una línea antes de `</section>` con este contenido: `<script src="js/script.js"></script>`
   
7. Actualiza la página en el navegador. Deberías ver algo como esto:
   ![Página web con estilos y botón](.images/image-1.png)

8. ¡Prueba a pulsar el botón!





