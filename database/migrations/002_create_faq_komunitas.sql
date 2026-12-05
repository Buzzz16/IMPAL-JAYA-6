CREATE TABLE IF NOT EXISTS faq_komunitas (
  id_faq BIGSERIAL PRIMARY KEY,
  pertanyaan VARCHAR(250) NOT NULL,
  jawaban TEXT NOT NULL,
  kategori VARCHAR(80) NOT NULL DEFAULT 'Umum',
  status_publikasi VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
    CHECK (status_publikasi IN ('DRAFT', 'PUBLISHED')),
  urutan INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_faq_komunitas_public
  ON faq_komunitas(status_publikasi, urutan, updated_at DESC);
