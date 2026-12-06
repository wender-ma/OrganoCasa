-- Cria tabelas de Tarefas Domésticas (linhas da tabela semanal) e Registros Diários (quem fez em cada dia)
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

ALTER TABLE public.chore_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chore_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Acesso a tarefas domesticas" ON public.chore_tasks
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Acesso a registros de tarefas" ON public.chore_logs
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

ALTER PUBLICATION supabase_realtime ADD TABLE public.chore_tasks;
ALTER PUBLICATION supabase_realtime ADD TABLE public.chore_logs;
