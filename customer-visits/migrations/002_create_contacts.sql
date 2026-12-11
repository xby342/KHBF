create table contacts (
  id text primary key,
  company text not null default '',
  name text not null,
  title text not null default '',
  department text not null default '',
  phone text not null default '',
  email text not null default '',
  wechat text not null default '',
  notes text not null default '',
  created_by text not null default '',
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index contacts_company_idx on contacts (company);
create index contacts_name_idx on contacts (name);
create index contacts_updated_at_idx on contacts (updated_at desc);
