# Ejecutar y modificar un PaaS sencillo

Para aprender el concepto de PaaS, trabajaremos con dos roles. En ambos casos se utiliza la máquina virtual creada en la parte de IaaS, pero se interactúa con ella de forma diferente.

En este caso, dispones de un servicio preparado y solo necesitas modificar algunos elementos. Así puedes centrarte en el código en lugar de la instalación y el mantenimiento de bibliotecas y paquetes, como en un producto PaaS real.

## Ejercicio

En este ejercicio, un alumno configura un servidor PostgreSQL con una API Flask para gestionar la creación de bases de datos y usuarios, como si fuera un PaaS de un proveedor cloud. El otro alumno utiliza la API para gestionar bases de datos y conectarse a ellas mediante código.

El código se encuentra en dos carpetas:

- **Alumno 1**: abre el código de [excercise_sql_owner](./excercise_sql_owner/)
  - En esta carpeta hay dos componentes que debe desplegar:
    - Un Dockerfile con una imagen de PostgreSQL
    - Un archivo `app.py` con una API Flask para interactuar con PostgreSQL en el contenedor
    - Copia también el código a la máquina virtual creada al principio de la sesión con el comando `scp`:
      ```sh
      scp -r excercise_sql_owner <edem-user>@<edem-user>-vm:~/
      ```
     - Después, conéctate a la máquina virtual:
        ```sh
        ssh <edem-user>@<edem-vm>
        cd excercise_sql_owner
        ```

- **Alumno 2**: abre el código de [excercise_sql_user](./excercise_sql_user/)
  - En esta carpeta se utilizan dos scripts:
    - `db_and_user_creation.py` para interactuar con la API y crear una base de datos y un usuario con contraseña
    - `sql_interaction.py` con el código básico para crear una tabla, insertar una fila y hacer una consulta sencilla


### excercise_sql_owner

Para desplegar el contenedor de PostgreSQL y la API, sigue estos pasos:

1. Crea un entorno virtual de Python para instalar las bibliotecas necesarias sin afectar a la instalación global
    ```sh
    python3 -m venv .venv
    source .venv/bin/activate
    ```

2. Instala las dependencias de `requirements.txt` en el entorno recién creado
   ```sh
   pip install -r requirements.txt
   ```

3. Construye la imagen Docker que contiene el servidor PostgreSQL
   ```sh
   docker build -t postgres-server .
   ```

4. Despliega el contenedor con la imagen de PostgreSQL
   ```sh
   docker run -d --name postgres-server-container -p 5432:5432 postgres-server
   ```

5. Una vez iniciado el contenedor, ejecuta la API Flask
   ```sh
   python app.py
   ````

6. Si todo ha funcionado, deberías ver mensajes similares a estos:
   ```sh
    * Serving Flask app 'app'
    * Debug mode: off
   WARNING: This is a development server. Do not use it in a production deployment. Use a production WSGI server instead.
    * Running on all addresses (0.0.0.0)
    * Running on http://127.0.0.1:5000
    * Running on http://192.168.1.144:5000
   Press CTRL+C to quit
   ```

### excercise_sql_user

Para interactuar con el servidor de bases de datos creado por tu compañero, sigue estos pasos:

1. Modifica el script `db_and_user_creation.py` para elegir tu nombre de usuario, contraseña y `db_name`

2. Después de modificar el archivo, ejecuta el script con:
   ```sh
   DB_IP_ADDRESS=<ip-address-vm-student-1> python db_and_user_creation.py
   ```

3. Si todo funciona, deberías ver estos mensajes:
   ```sh
    Create Database Response: {'message': "Database '<edem-username>_db}' created successfully."}
    Create User Response: {'message': "User '<edem-username>' created successfully with privileges on database '<edem-username>_db'"}
   ```

4. Tu compañero también debería ver en su pantalla dos mensajes similares a estos:
   ```ssh
   192.168.1.112 - - [<TIMESTAMP>] "POST /create_database HTTP/1.1" 201 -
   192.168.1.112 - - [<TIMESTAMP>] "POST /create_user HTTP/1.1" 201 -
    ```
    Esto indica que se ha llamado correctamente a los endpoints `create_database` y `create_user` mediante POST (respuesta 201).

5. Ahora puedes usar la base de datos y el usuario para crear una tabla e insertar valores. Modifica `sql_interaction.py` con los datos del script anterior y ejecútalo:
   ```sh
   python sql_interaction.py
   ```

6. Si todo funciona, deberías ver estos mensajes:
   ```sh
   Connected to the database!
   Table 'cloud_providers' created successfully.
   Data inserted successsfully.
   (1, 'AWS', 2002)
   (2, 'GCP', 2008)
   (3, 'AZURE', 2010)
   Connection closed.
   ```





