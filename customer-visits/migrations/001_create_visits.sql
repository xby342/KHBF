create table visits (
  id text primary key,
  customer text not null,
  contact text not null default '',
  visit_at timestamp not null,
  location text not null default '',
  purpose text not null default '',
  key_points text not null default '',
  needs text not null default '',
  conclusion text not null default '',
  next_actions text not null default '',
  follow_up_date date,
  follow_up_done boolean not null default false,
  stage text not null default '初步接触',
  amount numeric(16, 2) not null default 0,
  tags jsonb not null default '[]'::jsonb,
  is_sample boolean not null default false,
  created_by text not null default '',
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index visits_visit_at_idx on visits (visit_at desc);
create index visits_customer_idx on visits (customer);

create table app_meta (
  key text primary key,
  value text not null
);
