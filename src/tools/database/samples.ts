export const SCHEMA_SAMPLE = `CREATE TYPE order_status AS ENUM ('pending', 'paid', 'shipped', 'refunded');

CREATE TABLE customers (
  id          bigserial PRIMARY KEY,
  email       varchar(255) NOT NULL UNIQUE,
  full_name   text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE products (
  id          bigserial PRIMARY KEY,
  sku         varchar(32) NOT NULL UNIQUE,
  name        text NOT NULL,
  price       numeric(10,2) NOT NULL,
  tags        text[]
);

CREATE TABLE coupons (
  id          bigserial PRIMARY KEY,
  code        varchar(20) NOT NULL UNIQUE,
  percent_off integer NOT NULL
);

CREATE TABLE orders (
  id          bigserial PRIMARY KEY,
  customer_id bigint NOT NULL REFERENCES customers (id) ON DELETE CASCADE,
  coupon_id   bigint REFERENCES coupons (id) ON DELETE SET NULL,
  status      order_status NOT NULL DEFAULT 'pending',
  placed_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE order_items (
  order_id    bigint NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  product_id  bigint NOT NULL REFERENCES products (id),
  quantity    integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price  numeric(10,2) NOT NULL,
  PRIMARY KEY (order_id, product_id)
);

CREATE INDEX orders_customer_idx ON orders (customer_id);
COMMENT ON COLUMN orders.placed_at IS 'When the customer paid';
`
export const DIFF_BEFORE = `CREATE TABLE users (
  id         bigserial PRIMARY KEY,
  email      varchar(100) NOT NULL,
  name       text,
  legacy_ref text
);

CREATE TABLE posts (
  id        bigserial PRIMARY KEY,
  author_id bigint,
  title     varchar(200) NOT NULL,
  body      text
);
`
export const DIFF_AFTER = `CREATE TABLE users (
  id         bigserial PRIMARY KEY,
  email      varchar(255) NOT NULL UNIQUE,
  name       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE posts (
  id        bigserial PRIMARY KEY,
  author_id bigint REFERENCES users (id) ON DELETE CASCADE,
  title     varchar(200) NOT NULL,
  body      text,
  published boolean NOT NULL DEFAULT false
);

CREATE TABLE comments (
  id      bigserial PRIMARY KEY,
  post_id bigint NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
  body    text NOT NULL
);

CREATE INDEX posts_author_idx ON posts (author_id);
`
export const PLAN_SAMPLE = `Limit  (cost=48211.52..48211.57 rows=20 width=48) (actual time=1284.310..1284.318 rows=20 loops=1)
  ->  Sort  (cost=48211.52..48219.02 rows=3000 width=48) (actual time=1284.308..1284.313 rows=20 loops=1)
        Sort Key: (sum(oi.total)) DESC
        Sort Method: top-N heapsort  Memory: 27kB
        ->  HashAggregate  (cost=48094.19..48131.69 rows=3000 width=48) (actual time=1262.114..1275.907 rows=41822 loops=1)
              Group Key: c.name
              Batches: 5  Memory Usage: 4145kB  Disk Usage: 6240kB
              ->  Nested Loop  (cost=0.85..47931.44 rows=21700 width=22) (actual time=0.094..1128.442 rows=96210 loops=1)
                    ->  Nested Loop  (cost=0.43..38204.10 rows=2170 width=22) (actual time=0.071..701.880 rows=48105 loops=1)
                          ->  Seq Scan on orders o  (cost=0.00..29126.00 rows=2170 width=16) (actual time=0.052..512.640 rows=48105 loops=1)
                                Filter: ((status = 'paid'::text) AND (created_at >= '2026-01-01'::date))
                                Rows Removed by Filter: 951895
                          ->  Index Scan using customers_pkey on customers c  (cost=0.43..4.18 rows=1 width=22) (actual time=0.003..0.003 rows=1 loops=48105)
                                Index Cond: (id = o.customer_id)
                    ->  Index Scan using order_items_order_idx on order_items oi  (cost=0.42..4.38 rows=10 width=16) (actual time=0.006..0.008 rows=2 loops=48105)
                          Index Cond: (order_id = o.id)
Planning Time: 0.684 ms
Execution Time: 1291.027 ms
`
