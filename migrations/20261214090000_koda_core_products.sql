CREATE TABLE public.koda_business_products (
    business_id text NOT NULL REFERENCES fidelity."Business"(id) ON DELETE CASCADE,
    product text NOT NULL CHECK (product IN ('fidelity', 'menu')),
    activated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (business_id, product)
);

-- Access through the existing server-side connector and authorization checks.
ALTER TABLE public.koda_business_products ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.koda_business_products FROM PUBLIC, anon, authenticated;

-- Preserve access for businesses that already exist in this Fidelity branch.
INSERT INTO public.koda_business_products (business_id, product)
SELECT id, 'fidelity' FROM fidelity."Business"
ON CONFLICT DO NOTHING;
