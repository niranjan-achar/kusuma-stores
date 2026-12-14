create schema if not exists boutique;
revoke all on schema boutique from public;

create table boutique.store (
 id integer primary key check (id=1),
 version integer not null default 1,
 content jsonb not null
);
create table boutique.profiles(
 id uuid primary key, email text not null, name text not null default '', addresses jsonb not null default '[]',
 created timestamptz not null default now()
);
create table boutique.orders(
 id uuid primary key, customer uuid references boutique.profiles(id), email text not null, address jsonb not null,
 gift text not null, whatsapp boolean not null, quote jsonb not null, code text not null,
 status text not null default 'Awaiting payment' check(status in ('Awaiting payment','Confirmed','Preparing','Shipped','Delivered','Cancelled','Expired','Payment exception')),
 payment text not null default 'Pending' check(payment in ('Pending','Paid','Refund requested','Refunded','Refund failed')),
 provider text unique, payment_id text unique, refund_id text unique, tracking text not null default '',
 created timestamptz not null default now()
);
create index orders_customer on boutique.orders(customer, created desc);
create index pending_orders on boutique.orders(created) where status='Awaiting payment';
create table boutique.reviews(
 id uuid primary key default gen_random_uuid(), customer uuid not null references boutique.profiles(id),
 product text not null, name text not null, rating int not null check(rating between 1 and 5),
 body text not null, reply text not null default '',approved boolean not null default false,
 created timestamptz not null default now(),unique(customer,product)
);
create table boutique.enquiries(
 id uuid primary key default gen_random_uuid(), name text not null, email text not null, body text not null,
 custom boolean not null, resolved boolean not null default false, created timestamptz not null default now()
);
create table boutique.subscriptions(email text primary key, created timestamptz not null default now());
create table boutique.limits(bucket text primary key, attempts integer not null, expires timestamptz not null);
create table boutique.outbox(
 id uuid primary key default gen_random_uuid(), order_id uuid references boutique.orders(id),
 channel text not null, event text not null, attempts integer not null default 0, due timestamptz default now(),sent timestamptz,
 unique(order_id, channel, event)
);
create index outbox_due on boutique.outbox(due) where sent is null;
-- Deliberately no client policies. Only the server-side database owner accesses these tables.
alter table boutique.store enable row level security;
alter table boutique.profiles enable row level security;
alter table boutique.orders enable row level security;
alter table boutique.reviews enable row level security;
alter table boutique.enquiries enable row level security;
alter table boutique.subscriptions enable row level security;
alter table boutique.limits enable row level security;
alter table boutique.outbox enable row level security;
