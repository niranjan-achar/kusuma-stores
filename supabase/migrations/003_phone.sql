-- No SMS codes or plain phone numbers are stored in this table.
create table if not exists boutique.phone_checks (
  token_hash text primary key,
  phone_hash text not null,
  verified boolean not null default false,
  attempts smallint not null default 0,
  expires timestamptz not null default now() + interval '5 minutes'
);
create index if not exists phone_checks_expires on boutique.phone_checks(expires);
alter table boutique.phone_checks enable row level security;
