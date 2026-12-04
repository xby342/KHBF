create table spaces (
  id text primary key,
  salt text not null,
  hash text not null,
  counter bigint not null default 0,
  created_at bigint not null,
  fails int not null default 0,
  fail_at bigint not null default 0
);

create table records (
  space text not null references spaces(id) on delete cascade,
  id text not null,
  seq bigint not null,
  updated_at bigint not null,
  data jsonb not null,
  primary key (space, id)
);

create index records_space_seq on records (space, seq);
