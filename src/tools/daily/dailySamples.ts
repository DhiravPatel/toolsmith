// Sample keys are joined from pieces so code scanners don't take them for real ones.
export const SECRETS_SAMPLE = `2026-03-14 09:26:53 INFO  Starting api on 10.0.4.17:8080
2026-03-14 09:26:53 DEBUG DATABASE_URL=postgres://app:${'Tr0ub4dor'}@db.internal:5432/shop
2026-03-14 09:26:54 DEBUG config {"region": "eu-west-1", "accessKey": "${'AKIA' + 'IOSFODNN7EXAMPLE'}", "apiKey": "${'sample' + '-9f8e7d6c5b4a'}"}
2026-03-14 09:27:10 INFO  Login by ada@example.com from 203.0.113.42
2026-03-14 09:27:11 DEBUG > Authorization: Bearer ${'eyJhbGciOiJIUzI1NiJ9' + '.eyJzdWIiOiJhZGEifQ' + '.c2lnbmF0dXJl'}
2026-03-14 09:27:12 ERROR Payment failed for ada@example.com, card 4111 1111 1111 1111
    at charge (/Users/ada/shop/src/pay.ts:42:11)
`
export const KUBE_SAMPLE = `apiVersion: v1
kind: Secret
metadata:
  name: api-secrets
  namespace: shop
type: Opaque
data:
  DATABASE_URL: cG9zdGdyZXM6Ly9hcHA6cGFzc0BkYjo1NDMyL3Nob3A=
  REDIS_URL: cmVkaXM6Ly9jYWNoZTo2Mzc5
  SESSION_KEY: bm90LWEtcmVhbC1rZXk=
`
export const KUBE_ENV_SAMPLE = `DATABASE_URL=postgres://app:pass@db:5432/shop
REDIS_URL=redis://cache:6379
GREETING="Hello, world"
`
export const OPENAPI_SAMPLE = `openapi: 3.0.3
info:
  title: Shop API
  version: 1.4.0
  description: Products and orders for the online shop.
servers:
  - url: https://api.example.com/v1
security:
  - token: []
paths:
  /products:
    get:
      tags: [Products]
      summary: List products
      parameters:
        - { name: search, in: query, schema: { type: string }, description: Words to look for }
        - { name: limit, in: query, required: true, schema: { type: integer, default: 20 } }
      responses:
        '200':
          description: A page of products
          content:
            application/json:
              schema: { type: array, items: { $ref: '#/components/schemas/Product' } }
  /orders:
    post:
      tags: [Orders]
      summary: Place an order
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/NewOrder' }
      responses:
        '201':
          description: The order was placed
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Order' }
        '422':
          description: Something in the order is not valid
  /orders/{orderId}:
    parameters:
      - { name: orderId, in: path, required: true, schema: { type: string, format: uuid } }
    get:
      tags: [Orders]
      summary: Get one order
      responses:
        '200':
          description: The order
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Order' }
        '404':
          description: There is no order with this ID
    delete:
      tags: [Orders]
      summary: Cancel an order
      deprecated: true
      description: Use the refunds endpoint instead.
      responses:
        '204':
          description: Cancelled
components:
  securitySchemes:
    token: { type: http, scheme: bearer }
  schemas:
    Product:
      type: object
      required: [id, name, price]
      properties:
        id: { type: string, format: uuid }
        name: { type: string, example: Desk lamp }
        price: { type: number, example: 45.5, description: In euros }
        tags: { type: array, items: { type: string, example: office } }
    NewOrder:
      type: object
      required: [email, items]
      properties:
        email: { type: string, format: email }
        note: { type: string, description: Shown on the packing slip, example: Leave at the door }
        items:
          type: array
          items:
            type: object
            required: [productId, quantity]
            properties:
              productId: { type: string, format: uuid }
              quantity: { type: integer, minimum: 1 }
    Order:
      allOf:
        - $ref: '#/components/schemas/NewOrder'
        - type: object
          required: [id, status]
          properties:
            id: { type: string, format: uuid }
            status: { type: string, enum: [pending, paid, shipped] }
            placedAt: { type: string, format: date-time }
`

/** A small, made-up page load. */
export function harSample(): string {
  const at = Date.parse('2026-03-14T09:26:53.000Z')
  const rows: [string, string, number, string, number, number, number, string?, string?][] = [
    ['GET', 'https://shop.example.com/', 200, 'text/html', 18_400, 0, 180],
    ['GET', 'https://shop.example.com/assets/app.js', 200, 'text/javascript', 412_000, 190, 240],
    ['GET', 'https://shop.example.com/assets/app.css', 200, 'text/css', 38_000, 192, 90],
    ['GET', 'https://api.example.com/v1/me', 200, 'application/json', 640, 450, 75, undefined, '{"id":7,"name":"Ada"}'],
    ['GET', 'https://api.example.com/v1/products?limit=20', 200, 'application/json', 26_300, 455, 1850, undefined, '[{"id":1,"name":"Desk lamp","price":45.5}]'],
    ['GET', 'https://api.example.com/v1/products?limit=20', 200, 'application/json', 26_300, 470, 1790, undefined, '[{"id":1,"name":"Desk lamp","price":45.5}]'],
    ['GET', 'https://images.example.com/hero.png', 200, 'image/png', 1_840_000, 480, 960],
    ['POST', 'https://api.example.com/v1/orders', 422, 'application/json', 310, 2600, 130, '{"productId":1,"quantity":0}', '{"error":"quantity must be at least 1"}'],
    ['GET', 'https://ads.example.net/pixel.gif', 0, '', 0, 2650, 12],
  ]
  return JSON.stringify({
    log: {
      version: '1.2', creator: { name: 'Toolsmith sample', version: '1' }, pages: [],
      entries: rows.map(([method, url, status, mime, size, start, time, body, answer]) => ({
        startedDateTime: new Date(at + start).toISOString(), time,
        request: { method, url, headers: [{ name: 'Accept', value: '*/*' }, ...(url.includes('api.') ? [{ name: 'Authorization', value: 'Bearer sample-token' }] : []), ...(body ? [{ name: 'Content-Type', value: 'application/json' }] : [])], queryString: [], cookies: [], ...(body ? { postData: { mimeType: 'application/json', text: body } } : {}) },
        response: { status, statusText: '', headers: status ? [{ name: 'Content-Type', value: mime }] : [], cookies: [], content: { size, mimeType: mime, ...(answer ? { text: answer } : {}) }, _transferSize: size },
        timings: { blocked: 2, dns: start ? -1 : 14, connect: start ? -1 : 28, ssl: start ? -1 : 16, send: 1, wait: Math.round(time * 0.7), receive: Math.round(time * 0.2) },
      })),
    },
  })
}
