# B2B Orders System

Sistema de backoffice B2B compuesto por dos APIs REST (Customers y Orders), un Lambda orquestador y base de datos MySQL. Todo corre con Docker Compose en un único comando.

## Estructura del monorepo

```
.
├── customers-api/          → API de clientes (puerto 3001)
│   ├── src/
│   ├── openapi.yaml
│   ├── Dockerfile
│   └── package.json
├── orders-api/             → API de productos y órdenes (puerto 3002)
│   ├── src/
│   ├── openapi.yaml
│   ├── Dockerfile
│   └── package.json
├── lambda-orchestrator/    → Orquestador serverless (puerto 3003)
│   ├── src/
│   ├── serverless.yml
│   ├── Dockerfile
│   └── package.json
├── db/
│   ├── schema.sql
│   └── seed.sql
├── docker-compose.yml
└── README.md
```

---

## Levantar con Docker Compose

### Requisitos
- Docker Desktop instalado y corriendo

### Pasos

```bash
# 1. Clonar el repositorio
git clone <URL_DEL_REPO>
cd <nombre-del-repo>

# 2. Copiar variables de entorno (los valores por defecto funcionan para desarrollo local)
cp customers-api/.env.example customers-api/.env
cp orders-api/.env.example orders-api/.env
cp lambda-orchestrator/.env.example lambda-orchestrator/.env

# 3. Build y levantar todos los servicios
docker-compose build
docker-compose up -d

# 4. Verificar que todo esté corriendo
docker-compose ps
```

### Verificar servicios

```bash
curl http://localhost:3001/health   # → {"status":"ok","service":"customers-api"}
curl http://localhost:3002/health   # → {"status":"ok","service":"orders-api"}
curl http://localhost:3003/health   # → {"status":"ok","service":"lambda-orchestrator"}
```

> **Nota:** MySQL tarda ~2 minutos en inicializarse la primera vez. Los otros servicios esperan automáticamente hasta que la DB esté lista.

### Detener servicios

```bash
docker-compose down          # detiene y elimina contenedores
docker-compose down -v       # también elimina volúmenes (reset de DB)
```

---

## Variables de entorno

### customers-api y orders-api

| Variable        | Descripción                           | Valor por defecto                          |
|-----------------|---------------------------------------|--------------------------------------------|
| `PORT`          | Puerto del servidor                   | 3001 / 3002                                |
| `DB_HOST`       | Host de MySQL                         | `mysql` (dentro de Docker) / `localhost`   |
| `DB_PORT`       | Puerto de MySQL                       | `3306`                                     |
| `DB_USER`       | Usuario de MySQL                      | `b2b_user`                                 |
| `DB_PASSWORD`   | Contraseña de MySQL                   | `b2b_password`                             |
| `DB_NAME`       | Nombre de la base de datos            | `b2b_orders`                               |
| `JWT_SECRET`    | Secreto para firmar tokens JWT        | `super_secret_jwt_key_change_in_production`|
| `ADMIN_SECRET`  | Secreto para emitir tokens de admin   | `admin_secret_change_in_production`        |
| `SERVICE_TOKEN` | Token para comunicación interna       | `internal_service_token_change_in_production` |

### orders-api (adicional)

| Variable             | Descripción                  | Valor por defecto              |
|----------------------|------------------------------|--------------------------------|
| `CUSTOMERS_API_URL`  | URL base de customers-api    | `http://customers-api:3001`    |

### lambda-orchestrator

| Variable              | Descripción                                | Valor por defecto                             |
|-----------------------|--------------------------------------------|-----------------------------------------------|
| `SERVICE_TOKEN`       | Token para llamar endpoint interno         | `internal_service_token_change_in_production` |
| `CUSTOMERS_API_URL`   | URL base de customers-api                  | `http://customers-api:3001`                   |
| `ORDERS_API_URL`      | URL base de orders-api                     | `http://orders-api:3002`                      |
| `ORDERS_ADMIN_SECRET` | Secreto para obtener JWT de orders-api     | `admin_secret_change_in_production`           |

---

## Scripts NPM

Desde el directorio de cada servicio:

```bash
npm run build     # No-op para JS puro
npm start         # Inicia el servidor (producción)
npm run dev       # Inicia con nodemon (hot-reload, desarrollo)
npm run migrate   # Aplica schema.sql a la base de datos
npm run seed      # Aplica seed.sql con datos de ejemplo
```

---

## Autenticación

Las APIs usan **JWT Bearer tokens**. Para obtener un token:

```bash
# customers-api
curl -X POST http://localhost:3001/auth/token \
  -H "Content-Type: application/json" \
  -d '{"secret": "admin_secret_change_in_production"}'

# orders-api
curl -X POST http://localhost:3002/auth/token \
  -H "Content-Type: application/json" \
  -d '{"secret": "admin_secret_change_in_production"}'
```

Respuesta:
```json
{ "token": "eyJ...", "expires_in": 86400 }
```

Usa el token en todas las peticiones:
```
Authorization: Bearer <token>
```

---

## Ejemplos cURL

### Customers API (puerto 3001)

```bash
# Obtener token
TOKEN=$(curl -s -X POST http://localhost:3001/auth/token \
  -H "Content-Type: application/json" \
  -d '{"secret":"admin_secret_change_in_production"}' | grep -o '"token":"[^"]*"' | cut -d'"' -f4)

# Crear cliente
curl -X POST http://localhost:3001/customers \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"name": "ACME Corp", "email": "ops@acme.com", "phone": "+1-555-0100"}'

# Obtener cliente por ID
curl http://localhost:3001/customers/1 \
  -H "Authorization: Bearer $TOKEN"

# Buscar clientes
curl "http://localhost:3001/customers?search=acme&limit=10" \
  -H "Authorization: Bearer $TOKEN"

# Actualizar cliente
curl -X PUT http://localhost:3001/customers/1 \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"phone": "+1-555-9999"}'

# Eliminar cliente (soft delete)
curl -X DELETE http://localhost:3001/customers/1 \
  -H "Authorization: Bearer $TOKEN"
```

### Orders API — Productos (puerto 3002)

```bash
TOKEN=$(curl -s -X POST http://localhost:3002/auth/token \
  -H "Content-Type: application/json" \
  -d '{"secret":"admin_secret_change_in_production"}' | grep -o '"token":"[^"]*"' | cut -d'"' -f4)

# Crear producto
curl -X POST http://localhost:3002/products \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"sku": "WIDGET-XL", "name": "Widget XL", "price_cents": 9900, "stock": 100}'

# Actualizar precio/stock
curl -X PATCH http://localhost:3002/products/1 \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"price_cents": 8900, "stock": 150}'

# Listar productos
curl "http://localhost:3002/products?search=widget&limit=5" \
  -H "Authorization: Bearer $TOKEN"
```

### Orders API — Órdenes (puerto 3002)

```bash
# Crear orden
curl -X POST http://localhost:3002/orders \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{
    "customer_id": 1,
    "items": [
      {"product_id": 2, "qty": 3},
      {"product_id": 1, "qty": 1}
    ]
  }'

# Ver orden con items
curl http://localhost:3002/orders/1 \
  -H "Authorization: Bearer $TOKEN"

# Listar órdenes con filtros
curl "http://localhost:3002/orders?status=CREATED&limit=10" \
  -H "Authorization: Bearer $TOKEN"

# Confirmar orden (idempotente)
curl -X POST http://localhost:3002/orders/1/confirm \
  -H "Authorization: Bearer $TOKEN" \
  -H "X-Idempotency-Key: mi-clave-unica-123"

# Cancelar orden
curl -X POST http://localhost:3002/orders/1/cancel \
  -H "Authorization: Bearer $TOKEN"
```

### Lambda Orquestador (puerto 3003)

```bash
curl -X POST http://localhost:3003/orchestrator/create-and-confirm-order \
  -H "Content-Type: application/json" \
  -d '{
    "customer_id": 1,
    "items": [
      {"product_id": 2, "qty": 3}
    ],
    "idempotency_key": "abc-123",
    "correlation_id": "req-789"
  }'
```

Respuesta esperada:
```json
{
  "success": true,
  "correlationId": "req-789",
  "data": {
    "customer": {
      "id": 1,
      "name": "Acme Corp",
      "email": "acme@example.com",
      "phone": "+1-555-0100"
    },
    "order": {
      "id": 5,
      "status": "CONFIRMED",
      "total_cents": 14997,
      "items": [
        {
          "product_id": 2,
          "qty": 3,
          "unit_price_cents": 4999,
          "subtotal_cents": 14997
        }
      ]
    }
  }
}
```

---

## Invocar el Lambda en local (serverless-offline)

Si quieres correr el Lambda fuera de Docker usando serverless-offline:

```bash
cd lambda-orchestrator

# Instalar dependencias (incluyendo devDependencies)
npm install

# Crear .env con las URLs locales
cp .env.example .env
# Editar .env: CUSTOMERS_API_URL=http://localhost:3001, ORDERS_API_URL=http://localhost:3002

# Iniciar serverless-offline (puerto 3003)
npm run offline
# o directamente:
npx serverless offline --httpPort 3003

# El endpoint queda disponible en:
# POST http://localhost:3003/orchestrator/create-and-confirm-order
```

### Exponer el Lambda con ngrok (URL pública)

```bash
# En una terminal: levantar serverless-offline
cd lambda-orchestrator && npm run offline

# En otra terminal: exponer con ngrok
ngrok http 3003

# ngrok te dará una URL pública tipo:
# https://abc123.ngrok.io/orchestrator/create-and-confirm-order
```

---

## Desplegar en AWS Lambda

```bash
cd lambda-orchestrator

# Configurar credenciales AWS
aws configure

# Ajustar variables en serverless.yml o exportar:
export SERVICE_TOKEN=tu_token_aqui
export CUSTOMERS_API_URL=https://tu-customers-api.com
export ORDERS_API_URL=https://tu-orders-api.com
export ORDERS_ADMIN_SECRET=tu_secreto_aqui

# Desplegar
npx serverless deploy --stage prod

# El endpoint quedará en:
# POST https://<api-id>.execute-api.us-east-1.amazonaws.com/orchestrator/create-and-confirm-order
```

---

## Modelo de datos

```
customers                    products
─────────────────────        ─────────────────────
id INT PK AUTO_INCREMENT     id INT PK AUTO_INCREMENT
name VARCHAR(255)            sku VARCHAR(100) UNIQUE
email VARCHAR(255) UNIQUE    name VARCHAR(255)
phone VARCHAR(50)            price_cents INT
created_at TIMESTAMP         stock INT
deleted_at TIMESTAMP NULL    created_at TIMESTAMP

orders                       order_items
─────────────────────        ─────────────────────
id INT PK AUTO_INCREMENT     id INT PK AUTO_INCREMENT
customer_id INT FK           order_id INT FK
status ENUM(CREATED,         product_id INT FK
       CONFIRMED,CANCELED)   qty INT
total_cents INT              unit_price_cents INT
created_at TIMESTAMP         subtotal_cents INT
confirmed_at TIMESTAMP NULL

idempotency_keys
─────────────────────
key VARCHAR(255) PK
target_type VARCHAR(50)
target_id INT
status VARCHAR(50)
response_body JSON
created_at TIMESTAMP
expires_at TIMESTAMP
```

---

## Reglas de negocio

| Operación | Regla |
|---|---|
| Crear orden | Valida cliente (Customers API interna), verifica stock, descuenta stock en transacción |
| Confirmar orden | Solo desde estado `CREATED`; idempotente con `X-Idempotency-Key` (24h TTL) |
| Cancelar `CREATED` | Cancela siempre y restaura stock |
| Cancelar `CONFIRMED` | Solo si han pasado menos de 10 minutos desde `confirmed_at`, restaura stock |
| Endpoint interno | Requiere `Authorization: Bearer SERVICE_TOKEN` |
| Soft delete clientes | `DELETE /customers/:id` marca `deleted_at`, no elimina el registro |

---

## Documentación OpenAPI

- **Customers API:** `customers-api/openapi.yaml`
- **Orders API:** `orders-api/openapi.yaml`

Visualizar en [Swagger Editor](https://editor.swagger.io/): pegar el contenido del `.yaml` correspondiente.
