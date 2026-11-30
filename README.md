# Reseñas · Web de reseñas de películas, libros, series y videojuegos

Aplicación web completa para la asignatura **Programación de Servidores Web** (Grado en Ingeniería Informática, CUNEF Universidad): frontend, API REST, base de datos, seguridad y despliegue con Docker.

Los usuarios se registran, consultan el catálogo y publican reseñas (puntuación de 1 a 5 y comentario). Los administradores gestionan el catálogo y moderan reseñas y usuarios.

## Puesta en marcha con Docker (recomendado)

Requisitos: Docker Desktop (o Docker Engine + Compose).

```bash
git clone <url-del-repositorio>
cd resenas-app
cp .env.example .env        # en Windows (PowerShell): copy .env.example .env
```

Edita `.env` y **cambia `JWT_SECRET`** por un valor largo y aleatorio:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Arranca todo:

```bash
docker compose up --build
```

- Aplicación: <http://localhost:3000>
- Documentación de la API: <http://localhost:3000/api-docs>
- Usuario administrador inicial: el definido en `.env` (`ADMIN_EMAIL` / `ADMIN_PASSWORD`, por defecto `admin@resenas.local` / `Admin1234!`)

La primera vez se crean las tablas, el administrador y 24 elementos de ejemplo (16 películas, 4 libros, 3 series y 1 videojuego). Los datos persisten en un volumen de Docker.

Las 12 obras de ejemplo originales incluyen sus carteles o portadas; las 12 películas añadidas después se muestran sin imagen (se les puede asignar una desde Administración). Las imágenes están en `public/images/posters/` y funcionan sin claves de API. En Administración, el campo opcional **Cartel o portada** admite una ruta de esa carpeta o un enlace HTTPS directo. Se puede dejar vacío. Las fuentes de las imágenes están en [docs/carteles.md](docs/carteles.md).

Si ya existía una base de datos, el arranque añade las imágenes que faltan sin borrar usuarios, fichas ni reseñas ni sustituir imágenes personalizadas. La tabla `app_migrations` registra esta actualización para aplicarla una sola vez y respetar las portadas que después se quiten desde Administración.

```bash
docker compose down        # parar (conserva los datos)
docker compose down -v     # parar y BORRAR la base de datos
docker compose logs -f app # ver logs de la aplicación
```

> Si cambias `POSTGRES_PASSWORD`, usa una contraseña sin caracteres especiales (`@ : / ?`), porque se inserta en la URL de conexión. Si ya habías arrancado antes con otra contraseña, ejecuta `docker compose down -v` para recrear la base de datos.

## Ejecución en local (sin Docker para la app)

Requisitos: Node.js ≥ 20 y un PostgreSQL accesible.

```bash
npm install
cp .env.example .env     # ajusta DATABASE_URL a tu PostgreSQL local
npm run dev              # con recarga automática (nodemon)
# o bien: npm start
```

Una forma rápida de tener PostgreSQL local es levantar solo el servicio de base de datos con un puerto publicado:

```bash
docker run --name resenas-db -e POSTGRES_USER=resenas -e POSTGRES_PASSWORD=resenas \
  -e POSTGRES_DB=resenas -p 5432:5432 -d postgres:16-alpine
```

## Estructura del proyecto

```
resenas-app/
├── src/
│   ├── app.js                 # Configuración de Express (middlewares, rutas)
│   ├── server.js              # Arranque: conexión a BBDD, init y listen
│   ├── config/db.js           # Conexión Knex a PostgreSQL
│   ├── db/init.js             # Creación de tablas, admin inicial y datos de ejemplo
│   ├── routes/                # Rutas + reglas de validación
│   ├── controllers/           # Lógica de cada endpoint
│   ├── models/                # Acceso a datos (consultas Knex)
│   └── middlewares/           # auth (JWT, RBAC), validate, errores
├── public/                    # Frontend (HTML, CSS, JS)
├── openapi.yaml               # Especificación de la API
├── Dockerfile
├── docker-compose.yml
└── .env.example
```

## Modelo de datos

```
users (id, username*, email*, password_hash, role[user|admin], created_at)
items (id, title, type[movie|book|series|game|other], creator, year, description, poster_url, created_at)
reviews (id, user_id → users, item_id → items, rating 1-5, comment, created_at, updated_at)
          └─ UNIQUE (user_id, item_id): una reseña por usuario y elemento
```

`* = único`. Al borrar un usuario o un elemento se borran sus reseñas (`ON DELETE CASCADE`).

## API

Documentación interactiva en **`/api-docs`** (Swagger UI), generada desde `openapi.yaml`. Resumen (prefijo `/api/v1`):

| Método | Ruta | Acceso |
|---|---|---|
| POST | `/auth/register`, `/auth/login`, `/auth/logout` | Público |
| GET | `/auth/me` | Autenticado |
| GET | `/items`, `/items/:id`, `/items/:id/reviews` | Público |
| POST | `/items/:id/reviews` | Autenticado |
| PUT | `/reviews/:id` | Solo el autor |
| DELETE | `/reviews/:id` | Autor o admin |
| POST, PUT, DELETE | `/items`, `/items/:id` | Admin |
| GET | `/users` | Admin |
| PATCH | `/users/:id/role` | Admin |

Todas las respuestas siguen el formato `{ "data": ..., "message": ..., "error": ... }`. `GET /items` admite `?q=`, `?type=`, `?page=` y `?limit=`.

Ejemplo con cURL:

```bash
curl -c cookies.txt -X POST -H "Content-Type: application/json" \
  -d '{"email":"admin@resenas.local","password":"Admin1234!"}' http://localhost:3000/api/v1/auth/login
curl -b cookies.txt http://localhost:3000/api/v1/users
```

## Seguridad

| Medida | Dónde |
|---|---|
| Contraseñas con **bcrypt** (12 rondas, salt automático). Se valida el límite de 72 **bytes** de bcrypt (no caracteres) para que nunca se trunquen en silencio | `controllers/auth.controller.js`, `middlewares/validate.js` |
| **CORS** restrictivo: solo mismo origen por defecto; otros orígenes solo si se listan en `CORS_ORIGINS` (nunca `*`, porque hay cookies) | `app.js` |
| **Rate limiting** general en `/api` (600 peticiones / 15 min por IP) además del límite estricto de `/auth` | `app.js` |
| JWT firmado con **HS256 fijado** en firma y verificación (evita ataques de confusión de algoritmo) | `controllers/auth.controller.js`, `middlewares/auth.js` |
| Búsqueda con comodines `%` y `_` escapados | `models/item.js` |
| **JWT en cookie `HttpOnly` + `SameSite=Strict`** (no accesible desde JS; mitiga XSS y CSRF) y `Secure` con HTTPS | `middlewares/auth.js` |
| La sesión se revalida contra la BBDD en cada petición (cambios de rol efectivos al instante) | `middlewares/auth.js` |
| **RBAC** (`user` / `admin`) y control de acceso **por propiedad** (solo el autor edita su reseña) | `requireRole`, `reviews.controller.js` |
| **Validación y saneado** de entradas con express-validator, límite de 10 kB en JSON | `routes/*.js`, `app.js` |
| **Consultas parametrizadas** (Knex) contra inyección SQL | `models/*.js` |
| Prevención de **XSS**: el frontend inserta datos con `textContent`, nunca `innerHTML`; CSP de helmet | `public/js/common.js`, `app.js` |
| **helmet**: Content-Security-Policy, X-Frame-Options, nosniff, etc. | `app.js` |
| **Rate limiting** en login/registro (fuerza bruta) | `routes/auth.routes.js` |
| Mensajes de error genéricos, sin trazas ni detalles internos; mismo error si falla email o contraseña | `middlewares/errors.js`, `auth.controller.js` |
| Secretos en variables de entorno (`.env` fuera de Git); contenedor sin privilegios (usuario `node`); BBDD sin puerto expuesto | `.env.example`, `Dockerfile`, `docker-compose.yml` |

### Para producción real

- Servir por **HTTPS** (por ejemplo con NGINX + Let's Encrypt como proxy inverso) y poner `COOKIE_SECURE=true` (activa también HSTS).
- Si hay un proxy inverso delante, definir `TRUST_PROXY=1` para que el rate limit use la IP real.
- Usar un `JWT_SECRET` y una contraseña de administrador fuertes y cambiar la del administrador inicial.

## Flujo de trabajo en equipo (Git)

- Ramas: `main` (estable). Cada tarea en una rama `feature/`, `fix/` o `docs/` y Pull Request hacia `main`, con merge commit y ramas conservadas.
- Commits pequeños con mensajes descriptivos (`feat:`, `fix:`, `docs:`).
- Revisión del PR por otro miembro antes de fusionar.
- `.env` y `node_modules/` están en `.gitignore`: nunca se suben.

## Autores
Olivia Méndez Blanco y
Sofia Huch Mosquera
