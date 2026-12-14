-- Add BUKTI_TRANSFER doc_type and expanded admin rejection reasons (payment not received, amount mismatch, suspected fake)

DO $$
DECLARE
  c_name text;
BEGIN
  FOR c_name IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'identity_documents'::regclass
       AND contype = 'c'
       AND (
         pg_get_constraintdef(oid) LIKE '%doc_type%'
         OR pg_get_constraintdef(oid) LIKE '%reject_reason_code%'
       )
  LOOP
    EXECUTE format('ALTER TABLE identity_documents DROP CONSTRAINT %I', c_name);
  END LOOP;
END $$;

ALTER TABLE identity_documents
  ADD CONSTRAINT identity_documents_doc_type_check
    CHECK (doc_type IN ('KTP', 'SIM', 'BUKTI_TRANSFER')),
  ADD CONSTRAINT identity_documents_reject_reason_code_check
    CHECK (reject_reason_code IN (
      'PAYMENT_NOT_RECEIVED',
      'AMOUNT_MISMATCH',
      'BLUR',
      'EXPIRED_SIM',
      'NAME_MISMATCH',
      'WRONG_SIM_CLASS',
      'INCOMPLETE',
      'SUSPECTED_FAKE',
      'OTHER'
    ));
