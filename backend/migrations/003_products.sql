-- Products: the list a license's "License / product" is chosen from.

CREATE TABLE products (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
  notes      text CHECK (char_length(notes) <= 2000),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX products_name_lower_key ON products (lower(name));

-- Every product already typed on a license becomes a product. Spellings that
-- differ only in letter case or surrounding spaces become one product, named
-- with the spelling used most (the oldest one on a tie).
INSERT INTO products (name)
SELECT DISTINCT ON (key) spelling
  FROM (SELECT lower(btrim(product)) AS key, btrim(product) AS spelling,
               count(*) AS uses, min(created_at) AS first_used
          FROM licenses
         GROUP BY 1, 2) s
 ORDER BY key, uses DESC, first_used;

-- A product cannot be deleted while licenses still point at it. The license
-- keeps the product's name in `product`, kept in step when it is renamed.
ALTER TABLE licenses ADD COLUMN product_id uuid REFERENCES products(id) ON DELETE RESTRICT;

UPDATE licenses l
   SET product_id = p.id,
       product = p.name
  FROM products p
 WHERE lower(p.name) = lower(btrim(l.product));

ALTER TABLE licenses ALTER COLUMN product_id SET NOT NULL;
CREATE INDEX licenses_product_id_idx ON licenses (product_id);
