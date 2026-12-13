-- Allow Cisco Outshift QRNG as a quantum provider (added Dec 13 2026 after ANU's free quota ran out).
alter table entangled.quantum_records drop constraint quantum_records_provider_check;
alter table entangled.quantum_records add constraint quantum_records_provider_check
  check (provider = any (array['curby-q','anu-aqn','anu-legacy','outshift-qrng']));
