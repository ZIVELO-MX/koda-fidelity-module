CREATE TABLE public.koda_menu_grants (
    digest text PRIMARY KEY,
    subject text NOT NULL,
    challenge text NOT NULL,
    expires_at timestamptz NOT NULL
);
CREATE TABLE public.koda_menu_sessions (
    digest text PRIMARY KEY,
    subject text NOT NULL,
    expires_at timestamptz NOT NULL
);
ALTER TABLE public.koda_menu_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.koda_menu_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.koda_menu_grants, public.koda_menu_sessions FROM PUBLIC, anon, authenticated;
