# LoveMe · backend de notificaciones

Este servidor manda las notificaciones push con Firebase Cloud Messaging. Llegan aunque la app esté cerrada.

Funciona así:

1. La base de datos de Supabase avisa a este servidor (`POST /hook`) cada vez que hay:
   - un mensaje nuevo;
   - una reacción;
   - un ping: "te estoy pensando", "¿dónde estás?", "salió de casa" o "llegó a casa";
   - un momento nuevo, incluido "momento juntos".
2. El servidor busca el token del teléfono de la pareja en la tabla `push_tokens`.
3. Luego le envía el aviso por FCM.

No tiene límites de envío: FCM es gratis y el servidor es tuyo.

- **Puerto:** escucha en `127.0.0.1:47832`. Es un puerto alto para no chocar con tus otras apps de PM2. Puedes cambiarlo en `.env`.
- **Dependencias:** solo necesita **Node 18 o más**.

## 1. Subir al servidor

Copia la carpeta `backend/` al servidor, sin `node_modules` ni `.env`. Por ejemplo, a `/var/www/loveme-push`. Luego:

```bash
cd /var/www/loveme-push
npm ci --omit=dev
cp .env.example .env
nano .env
```

Llena estos valores en `.env`:

| Variable | De dónde sale |
|---|---|
| `PUSH_SECRET` | La clave de `private.push_config` en `supabase/schema.sql`. Es el último valor de la línea `values (1, 'https://…', '…')`. |
| `SUPABASE_URL` | Ya viene puesta. |
| `SUPABASE_SERVICE_KEY` | Supabase → **Project Settings → API Keys** → clave **service_role** o **secret**. Solo va en el servidor, nunca en la app. |
| `FIREBASE_SERVICE_ACCOUNT_FILE` | El `.json` de la cuenta de servicio de Firebase. Súbelo al servidor como `firebase-service-account.json`, en esta misma carpeta. |

Después protege los archivos con secretos:

```bash
chmod 600 .env firebase-service-account.json
```

## 2. Arrancar con PM2

```bash
pm2 start ecosystem.config.cjs
pm2 save
curl http://127.0.0.1:47832/health
```

`curl` debe responder `{"ok":true,...}`.

Para ver los registros:

```bash
pm2 logs loveme-push
```

Cada aviso sale en el registro así: `[hook] messages/INSERT → {"sent":1,"tokens":1}`.

## 3. Nginx + HTTPS

1. Copia `deploy/nginx-loveme-push.conf` a `/etc/nginx/sites-available/loveme-push`.
2. En ese archivo, cambia `push.TU-DOMINIO.com` por tu subdominio. Ese subdominio tiene que apuntar con un registro DNS A a la IP del servidor.
3. Actívalo y saca el certificado:

```bash
sudo ln -s /etc/nginx/sites-available/loveme-push /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d push.TU-DOMINIO.com
```

Para probar desde afuera:

```bash
curl https://push.TU-DOMINIO.com/health
```

## 4. Decirle a Supabase que avise aquí

En Supabase, abre **SQL Editor** y ejecuta esto, cambiando el dominio por el tuyo:

```sql
update private.push_config set url = 'https://push.TU-DOMINIO.com/hook' where id = 1;
```

Desde ese momento los avisos salen por tu servidor. La función `push` de Supabase ya no se usa y la puedes borrar.

## Probar un aviso a mano

```bash
curl -X POST https://push.TU-DOMINIO.com/test \
  -H "x-push-secret: TU_PUSH_SECRET" -H "Content-Type: application/json" \
  -d '{"user_id":"ID-DEL-USUARIO"}'
```

## Actualizar

```bash
git pull   # o copia los archivos nuevos
npm ci --omit=dev
pm2 restart loveme-push
```
