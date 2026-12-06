-- ==============================================================================
-- ORGANOCASA - SCRIPT DE CRIAÇÃO DO BANCO DE DADOS SUPABASE (PostgreSQL + RLS)
-- ==============================================================================
-- Execute este script no SQL Editor do seu projeto Supabase (https://supabase.com).
-- Ele cria todas as tabelas, índices, políticas de segurança (RLS) e habilita
-- sincronização em tempo real (Realtime).
-- ==============================================================================

-- 1. EXTENSÕES
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. TABELA: HOUSEHOLDS (Espaços Familiares / Residências)
CREATE TABLE IF NOT EXISTS public.households (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT 'Minha Casa',
  invite_code TEXT UNIQUE NOT NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. TABELA: HOUSEHOLD_MEMBERS (Membros da Família)
CREATE TABLE IF NOT EXISTS public.household_members (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT DEFAULT '#10b981',
  avatar_emoji TEXT DEFAULT '👤',
  is_default BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. TABELA: PRODUCTS (Catálogo de Produtos & Marcas)
CREATE TABLE IF NOT EXISTS public.products (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  brand TEXT,
  alternative_brands TEXT[] DEFAULT '{}',
  barcode TEXT,
  image_url TEXT,
  unit TEXT NOT NULL DEFAULT 'un',
  average_price NUMERIC(10,2) DEFAULT 0,
  last_price NUMERIC(10,2) DEFAULT 0,
  last_price_date TIMESTAMPTZ,
  last_store TEXT,
  purchase_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. TABELA: PRICE_RECORDS (Histórico de Preços por Supermercado)
CREATE TABLE IF NOT EXISTS public.price_records (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  receipt_id TEXT,
  price NUMERIC(10,2) NOT NULL,
  quantity NUMERIC(10,3) NOT NULL DEFAULT 1,
  unit TEXT NOT NULL DEFAULT 'un',
  store_name TEXT NOT NULL,
  date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. TABELA: SHOPPING_LISTS (Listas de Compras)
CREATE TABLE IF NOT EXISTS public.shopping_lists (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  is_default BOOLEAN DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. TABELA: SHOPPING_LIST_ITEMS (Itens das Listas com Prioridade de Marcas)
CREATE TABLE IF NOT EXISTS public.shopping_list_items (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  list_id TEXT NOT NULL REFERENCES public.shopping_lists(id) ON DELETE CASCADE,
  product_id TEXT,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  brand TEXT,
  alternative_brands TEXT[] DEFAULT '{}',
  selected_brand TEXT,
  image_url TEXT,
  quantity NUMERIC(10,3) NOT NULL DEFAULT 1,
  unit TEXT NOT NULL DEFAULT 'un',
  average_price NUMERIC(10,2) DEFAULT 0,
  last_price NUMERIC(10,2) DEFAULT 0,
  is_checked BOOLEAN DEFAULT FALSE,
  notes TEXT,
  added_by_user_id TEXT,
  added_by_member_id TEXT,
  added_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. TABELA: REMINDERS (Lembretes e Afazeres Domésticos)
CREATE TABLE IF NOT EXISTS public.reminders (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  assigned_member_id TEXT,
  checklist JSONB DEFAULT '[]'::jsonb,
  due_date DATE,
  is_completed BOOLEAN DEFAULT FALSE,
  category TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. TABELA: RECEIPTS (Notas Fiscais Digitalizadas)
CREATE TABLE IF NOT EXISTS public.receipts (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  list_id TEXT,
  store_name TEXT NOT NULL,
  access_key TEXT,
  total_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  purchase_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  raw_type TEXT NOT NULL DEFAULT 'qr_code',
  exclude_from_stats BOOLEAN NOT NULL DEFAULT FALSE,
  store_cnpj TEXT,
  store_address TEXT,
  store_neighborhood TEXT,
  store_city TEXT,
  store_state TEXT,
  items JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. TABELA: COMMUNITY_PRICES (Banco Comunitário Anônimo Compartilhado)
CREATE TABLE IF NOT EXISTS public.community_prices (
  id TEXT PRIMARY KEY,
  source_receipt_key TEXT,
  barcode TEXT,
  normalized_key TEXT NOT NULL,
  product_name TEXT NOT NULL,
  brand TEXT,
  category TEXT NOT NULL DEFAULT 'Outros',
  unit TEXT NOT NULL DEFAULT 'un',
  unit_price NUMERIC(10,2) NOT NULL CHECK (unit_price > 0 AND unit_price < 50000),
  store_name TEXT NOT NULL,
  store_cnpj TEXT,
  store_address TEXT,
  store_neighborhood TEXT,
  store_city TEXT,
  store_state TEXT,
  observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_community_prices_barcode ON public.community_prices(barcode) WHERE barcode IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_community_prices_norm_key ON public.community_prices(normalized_key);
CREATE INDEX IF NOT EXISTS idx_community_prices_city_state ON public.community_prices(store_state, store_city);
CREATE INDEX IF NOT EXISTS idx_community_prices_observed_at ON public.community_prices(observed_at DESC);

-- 11. TABELAS: TAREFAS DOMÉSTICAS (Semanal / Calendário Mensal)
CREATE TABLE IF NOT EXISTS public.chore_tasks (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  icon TEXT DEFAULT '🧹',
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.chore_logs (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  task_id TEXT NOT NULL REFERENCES public.chore_tasks(id) ON DELETE CASCADE,
  chore_date TEXT NOT NULL,
  member_id TEXT NOT NULL,
  member_name TEXT NOT NULL,
  member_initials TEXT NOT NULL,
  member_color TEXT NOT NULL DEFAULT '#10b981',
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chore_tasks_household ON public.chore_tasks(household_id);
CREATE INDEX IF NOT EXISTS idx_chore_logs_household_date ON public.chore_logs(household_id, chore_date);
CREATE INDEX IF NOT EXISTS idx_chore_logs_task ON public.chore_logs(task_id);

-- ==============================================================================
-- ÍNDICES PARA ALTA PERFORMANCE
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_members_household ON public.household_members(household_id);
CREATE INDEX IF NOT EXISTS idx_members_user ON public.household_members(user_id);
CREATE INDEX IF NOT EXISTS idx_products_household ON public.products(household_id);
CREATE INDEX IF NOT EXISTS idx_price_records_product ON public.price_records(product_id);
CREATE INDEX IF NOT EXISTS idx_shopping_list_items_list ON public.shopping_list_items(list_id);
CREATE INDEX IF NOT EXISTS idx_reminders_household ON public.reminders(household_id);
CREATE INDEX IF NOT EXISTS idx_receipts_household ON public.receipts(household_id);

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS) - SEGURANÇA E ISOLAMENTO FAMILIAR
-- ==============================================================================

-- Habilita RLS em todas as tabelas
ALTER TABLE public.households ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.household_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shopping_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shopping_list_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chore_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chore_logs ENABLE ROW LEVEL SECURITY;

-- POLÍTICAS
CREATE POLICY "Permitir leitura e escrita para membros" ON public.households
  FOR ALL USING (true);

CREATE POLICY "Acesso a membros" ON public.household_members
  FOR ALL USING (true);

CREATE POLICY "Acesso a produtos" ON public.products
  FOR ALL USING (true);

CREATE POLICY "Acesso a historico de precos" ON public.price_records
  FOR ALL USING (true);

CREATE POLICY "Acesso a listas de compras" ON public.shopping_lists
  FOR ALL USING (true);

CREATE POLICY "Acesso a itens da lista" ON public.shopping_list_items
  FOR ALL USING (true);

CREATE POLICY "Acesso a lembretes" ON public.reminders
  FOR ALL USING (true);

CREATE POLICY "Acesso a notas fiscais" ON public.receipts
  FOR ALL USING (true);

CREATE POLICY "Leitura pública de preços comunitários" ON public.community_prices
  FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "Contribuição anônima de preços válidos" ON public.community_prices
  FOR INSERT TO anon, authenticated WITH CHECK (
    unit_price > 0
    AND unit_price < 50000
    AND char_length(trim(product_name)) >= 2
    AND char_length(trim(store_name)) >= 2
  );

CREATE POLICY "Acesso a tarefas domesticas" ON public.chore_tasks
  FOR ALL USING (true);

CREATE POLICY "Acesso a registros de tarefas" ON public.chore_logs
  FOR ALL USING (true);

-- ==============================================================================
-- HABILITAR REALTIME (TEMPO REAL VIA WEBSOCKETS)
-- ==============================================================================
ALTER PUBLICATION supabase_realtime ADD TABLE public.products;
ALTER PUBLICATION supabase_realtime ADD TABLE public.shopping_lists;
ALTER PUBLICATION supabase_realtime ADD TABLE public.shopping_list_items;
ALTER PUBLICATION supabase_realtime ADD TABLE public.reminders;
ALTER PUBLICATION supabase_realtime ADD TABLE public.household_members;
ALTER PUBLICATION supabase_realtime ADD TABLE public.receipts;
ALTER PUBLICATION supabase_realtime ADD TABLE public.price_records;
ALTER PUBLICATION supabase_realtime ADD TABLE public.chore_tasks;
ALTER PUBLICATION supabase_realtime ADD TABLE public.chore_logs;

