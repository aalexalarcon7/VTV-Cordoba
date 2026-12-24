-- =============================================================================
-- DATOS DE DEMOSTRACIÓN — NUNCA aplicar en producción.
-- Categorías, tarifas, plazos, defectos, series y formatos son ficticios y
-- solo sirven para navegar y evaluar la aplicación.
-- =============================================================================

-- Usuarios demo (en Supabase real se crean desde Usuarios, con contraseña).
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-4000-a000-000000000001', 'jefe@demo.local', '{"role":"jefe"}', '{"full_name":"Laura Méndez"}'),
  ('00000000-0000-4000-a000-000000000002', 'gerente@demo.local', '{"role":"gerente"}', '{"full_name":"Diego Ferreyra"}'),
  ('00000000-0000-4000-a000-000000000003', 'trabajador@demo.local', '{"role":"trabajador"}', '{"full_name":"Sofía Paz"}'),
  ('00000000-0000-4000-a000-000000000004', 'trabajador2@demo.local', '{"role":"trabajador"}', '{"full_name":"Martín Ríos"}');

update auth.users set last_sign_in_at = now();

insert into public.employees (profile_id, full_name, position, hired_on, base_salary_cents) values
  ('00000000-0000-4000-a000-000000000001', 'Laura Méndez', 'Jefa de planta', '2024-03-01', null),
  ('00000000-0000-4000-a000-000000000002', 'Diego Ferreyra', 'Gerente', '2024-05-15', 145000000),
  ('00000000-0000-4000-a000-000000000003', 'Sofía Paz', 'Inspectora', '2025-02-01', 98000000),
  ('00000000-0000-4000-a000-000000000004', 'Martín Ríos', 'Inspector', '2025-08-11', 98000000);
insert into public.employees (full_name, position, hired_on, base_salary_cents) values
  ('Carla Benítez', 'Administrativa', '2025-01-06', 90000000);
update public.employees e set doc_number = v.doc, phone = v.phone
  from (values ('Laura Méndez', '25111222', '3515550101'), ('Diego Ferreyra', '28333444', '3515550102'), ('Sofía Paz', '35666777', '3515550103'),
               ('Martín Ríos', '37888999', '3515550104'), ('Carla Benítez', '33222111', '3515550105')) as v(name, doc, phone)
 where e.full_name = v.name;
insert into public.employees (full_name, doc_number, position, hired_on, active, ended_on, end_reason) values
  ('Rubén Castro', '22444555', 'Inspector', '2024-03-01', false, '2026-06-30', 'Se jubiló');
insert into public.salary_rates (employee_id, from_month, pay_period, amount_cents)
select id, date_trunc('month', hired_on)::date, case when full_name = 'Martín Ríos' then 'quincenal' else 'mensual' end,
       case when full_name = 'Martín Ríos' then base_salary_cents / 2 else base_salary_cents end
from public.employees where base_salary_cents is not null;

update public.app_settings set value = '{"nombre": "Planta VTV Córdoba (nombre provisorio)", "direccion": "Dirección a definir", "cuit": null, "telefono": null}'
 where key = 'planta.datos';
-- Valores demo, pero siguen marcados como pendientes de definir.
update public.app_settings set value = '10' where key = 'cuentas.plazo_pago_dias';
update public.app_settings set value = '{"plazo_dias": 30, "cobra": false}' where key = 'reinspeccion.condicional';
update public.app_settings set value = '{"plazo_dias": 60, "cobra": true}' where key = 'reinspeccion.rechazado';

insert into public.inspection_lines (code, name, sort) values ('L1', 'Línea 1', 1), ('L2', 'Línea 2', 2);
insert into public.workstations (code, name, kind) values ('REC', 'Recepción', 'recepcion'), ('CAJA', 'Caja', 'cobro');

insert into public.vehicle_categories (code, name, validity_months, sort) values
  ('AUTO', 'Automóvil particular', 12, 1),
  ('MOTO', 'Motocicleta', 12, 2),
  ('UTIL', 'Pick-up / utilitario', 12, 3),
  ('CARGA', 'Camión de carga', 6, 4),
  ('PASAJ', 'Transporte de pasajeros', 6, 5);

insert into public.tariffs (category_id, concept, amount_cents, valid_from, notes)
select c.id, t.concept, t.amount, current_date - 120, 'Tarifa de demostración'
from public.vehicle_categories c
join (values ('AUTO', 'inspeccion', 4500000), ('AUTO', 'reinspeccion', 2200000),
             ('MOTO', 'inspeccion', 2200000), ('MOTO', 'reinspeccion', 1100000),
             ('UTIL', 'inspeccion', 5200000), ('UTIL', 'reinspeccion', 2600000),
             ('CARGA', 'inspeccion', 7800000), ('CARGA', 'reinspeccion', 3900000),
             ('PASAJ', 'inspeccion', 8500000), ('PASAJ', 'reinspeccion', 4200000)) as t(code, concept, amount)
  on t.code = c.code;
-- Aumento programado (muestra el versionado de tarifas).
insert into public.tariffs (category_id, concept, amount_cents, valid_from, notes)
select id, 'inspeccion', 4900000, current_date + 20, 'Aumento programado (demo)' from public.vehicle_categories where code = 'AUTO';

insert into public.defect_catalog (code, description, group_name) values
  ('LUZ-01', 'Luces bajas desalineadas', 'Iluminación'),
  ('LUZ-02', 'Luz de freno inoperante', 'Iluminación'),
  ('FRE-01', 'Desequilibrio de frenado en eje delantero', 'Frenos'),
  ('FRE-02', 'Freno de mano con eficacia insuficiente', 'Frenos'),
  ('NEU-01', 'Neumático con desgaste fuera de límite', 'Neumáticos'),
  ('DIR-01', 'Juego excesivo en dirección', 'Dirección'),
  ('SUS-01', 'Amortiguador con pérdida de fluido', 'Suspensión'),
  ('EMI-01', 'Emisión de gases fuera de rango', 'Emisiones'),
  ('SEG-01', 'Cinturón de seguridad defectuoso', 'Seguridad'),
  ('SEG-02', 'Parabrisas con fisura en zona de visión', 'Seguridad');

insert into public.customer_accounts (name, tax_id, phone, credit_limit_cents) values
  ('Transporte Serrano S.R.L.', '30712345678', '3514001122', 150000000),
  ('Remises del Centro', '30798765432', '3514556677', null);
insert into public.bank_accounts (name, bank_name, account_ref) values ('Cuenta bancaria principal (demo)', 'Banco demo', '···· 4821');

insert into public.expense_categories (code, name, affects_profit, sort) values
  ('insumos', 'Insumos de oficina', true, 1),
  ('documentacion', 'Insumos de documentación', true, 2),
  ('servicios', 'Servicios (luz, agua, internet)', true, 3),
  ('mantenimiento', 'Mantenimiento de equipos', true, 4),
  ('sueldos', 'Sueldos y cargas', true, 5),
  ('anticipos', 'Anticipos a rendir', false, 6);

insert into public.payment_obligations (name, category_id, amount_cents, due_on)
select v.name, c.id, v.amount, current_date + v.days
from (values ('Alquiler del predio', 'servicios', 120000000, 2), ('Energía eléctrica', 'servicios', 18500000, 6),
             ('Servicio técnico de frenómetro', 'mantenimiento', 32000000, 12)) as v(name, code, amount, days)
join public.expense_categories c on c.code = v.code;

-- Documentación: series de numeración y formatos provisorios.
insert into public.document_series (kind_id, code, prefix, pad_length, range_start, range_end, next_number)
select id, 'DEMO-' || upper(code), '', case code when 'oblea' then 7 else 8 end, 1,
       case code when 'oblea' then 400 else 2000 end, 1
from public.document_kinds;

insert into public.document_rules (result, kind_id)
select r.result, k.id from public.document_kinds k
join (values ('aprobado', 'oblea'), ('aprobado', 'formulario'))
  as r(result, kind) on r.kind = k.code;

insert into public.document_templates (kind_id, version, name, status, layout)
select id, 1, 'Oblea para perforar', 'activa', '{"page": {"width_mm": 100, "height_mm": 58, "mode": "punch"}, "elements": []}'::jsonb
from public.document_kinds where code = 'oblea';

-- Copia de src/lib/documents/certificate-layout.json (una prueba verifica que coincidan).
insert into public.document_templates (kind_id, version, name, status, layout)
select id, 1, 'Certificado preimpreso', 'activa', '{
  "page": {"width_mm": 210, "height_mm": 148, "mode": "preprinted"},
  "elements": [
    {"type": "text", "x": 7, "y": 8, "w": 110, "text": "Papel preimpreso (guía en pantalla, no se imprime)", "size": 7, "guide": true},
    {"type": "text", "x": 150, "y": 24, "w": 18, "text": "N° del papel", "size": 6, "guide": true},
    {"type": "number", "x": 168, "y": 22.5, "w": 36, "size": 11, "guide": true},
    {"type": "box", "x": 6, "y": 6, "w": 200, "h": 0.2, "guide": true},
    {"type": "box", "x": 6, "y": 29, "w": 200, "h": 0.2, "guide": true},
    {"type": "box", "x": 6, "y": 37, "w": 200, "h": 0.2, "guide": true},
    {"type": "box", "x": 6, "y": 45, "w": 200, "h": 0.2, "guide": true},
    {"type": "box", "x": 6, "y": 53, "w": 200, "h": 0.2, "guide": true},
    {"type": "box", "x": 6, "y": 58, "w": 200, "h": 0.2, "guide": true},
    {"type": "box", "x": 6, "y": 67, "w": 200, "h": 0.2, "guide": true},
    {"type": "box", "x": 6, "y": 71, "w": 200, "h": 0.2, "guide": true},
    {"type": "box", "x": 6, "y": 80, "w": 200, "h": 0.2, "guide": true},
    {"type": "box", "x": 6, "y": 84, "w": 200, "h": 0.2, "guide": true},
    {"type": "box", "x": 6, "y": 93, "w": 200, "h": 0.2, "guide": true},
    {"type": "box", "x": 6, "y": 97, "w": 200, "h": 0.2, "guide": true},
    {"type": "box", "x": 6, "y": 110, "w": 200, "h": 0.2, "guide": true},
    {"type": "box", "x": 6, "y": 116, "w": 200, "h": 0.2, "guide": true},
    {"type": "box", "x": 6, "y": 141.8, "w": 200, "h": 0.2, "guide": true},
    {"type": "box", "x": 6, "y": 6, "w": 0.2, "h": 136, "guide": true},
    {"type": "box", "x": 206, "y": 6, "w": 0.2, "h": 136, "guide": true},
    {"type": "box", "x": 154, "y": 37, "w": 0.2, "h": 8, "guide": true},
    {"type": "box", "x": 118, "y": 45, "w": 0.2, "h": 8, "guide": true},
    {"type": "box", "x": 72, "y": 58, "w": 0.2, "h": 9, "guide": true},
    {"type": "box", "x": 130, "y": 58, "w": 0.2, "h": 9, "guide": true},
    {"type": "box", "x": 180, "y": 58, "w": 0.2, "h": 9, "guide": true},
    {"type": "box", "x": 72, "y": 71, "w": 0.2, "h": 9, "guide": true},
    {"type": "box", "x": 149, "y": 71, "w": 0.2, "h": 9, "guide": true},
    {"type": "box", "x": 72, "y": 84, "w": 0.2, "h": 9, "guide": true},
    {"type": "box", "x": 149, "y": 84, "w": 0.2, "h": 9, "guide": true},
    {"type": "box", "x": 72, "y": 97, "w": 0.2, "h": 13, "guide": true},
    {"type": "box", "x": 137, "y": 97, "w": 0.2, "h": 13, "guide": true},
    {"type": "text", "x": 7.5, "y": 31.5, "w": 60, "text": "TITULAR", "size": 5.5, "guide": true},
    {"type": "text", "x": 7.5, "y": 39.5, "w": 60, "text": "DOMICILIO", "size": 5.5, "guide": true},
    {"type": "text", "x": 155.5, "y": 39.5, "w": 12, "text": "DOC. N°", "size": 5.5, "guide": true},
    {"type": "text", "x": 7.5, "y": 47.5, "w": 60, "text": "PROVINCIA", "size": 5.5, "guide": true},
    {"type": "text", "x": 119.5, "y": 47.5, "w": 16, "text": "LOCALIDAD", "size": 5.5, "guide": true},
    {"type": "text", "x": 119.5, "y": 54, "w": 18, "text": "COD. POSTAL", "size": 5.5, "guide": true},
    {"type": "text", "x": 74, "y": 54, "w": 44, "text": "IDENTIFICACIÓN DEL VEHÍCULO", "size": 6, "guide": true},
    {"type": "text", "x": 7.5, "y": 61, "w": 60, "text": "DOMINIO", "size": 5.5, "guide": true},
    {"type": "text", "x": 73.5, "y": 61, "w": 12, "text": "MARCA", "size": 5.5, "guide": true},
    {"type": "text", "x": 131, "y": 61, "w": 12, "text": "MODELO", "size": 5.5, "guide": true},
    {"type": "text", "x": 181, "y": 58.5, "w": 10, "text": "AÑO", "size": 5.5, "guide": true},
    {"type": "text", "x": 6, "y": 67.6, "w": 200, "text": "MOTOR", "size": 6, "guide": true, "align": "center"},
    {"type": "text", "x": 7.5, "y": 74, "w": 60, "text": "MARCA", "size": 5.5, "guide": true},
    {"type": "text", "x": 73.5, "y": 74, "w": 8, "text": "N°", "size": 5.5, "guide": true},
    {"type": "text", "x": 150.5, "y": 74, "w": 10, "text": "COMB.", "size": 5.5, "guide": true},
    {"type": "text", "x": 6, "y": 80.6, "w": 200, "text": "CARROCERÍA", "size": 6, "guide": true, "align": "center"},
    {"type": "text", "x": 7.5, "y": 87, "w": 60, "text": "MARCA", "size": 5.5, "guide": true},
    {"type": "text", "x": 73.5, "y": 87, "w": 8, "text": "N°", "size": 5.5, "guide": true},
    {"type": "text", "x": 150.5, "y": 87, "w": 8, "text": "TIPO", "size": 5.5, "guide": true},
    {"type": "text", "x": 6, "y": 93.6, "w": 200, "text": "OBLEA · VENCIMIENTO · CENTRO DE REVISIÓN", "size": 6, "guide": true, "align": "center"},
    {"type": "text", "x": 7.5, "y": 101.5, "w": 60, "text": "OBLEA N°", "size": 5.5, "guide": true},
    {"type": "text", "x": 73.5, "y": 101.5, "w": 30, "text": "FECHA REVISIÓN", "size": 5.5, "guide": true},
    {"type": "text", "x": 138.5, "y": 101.5, "w": 32, "text": "FECHA DE VENCIMIENTO", "size": 5.5, "guide": true},
    {"type": "text", "x": 7.5, "y": 112, "w": 60, "text": "CENTRO DE REVISIÓN", "size": 5.5, "guide": true},
    {"type": "text", "x": 7.5, "y": 120.5, "w": 60, "text": "USUARIO", "size": 5.5, "guide": true},
    {"type": "text", "x": 7.5, "y": 127.5, "w": 60, "text": "DOCUMENTO", "size": 5.5, "guide": true},
    {"type": "text", "x": 7.5, "y": 135, "w": 60, "text": "FIRMA", "size": 5.5, "guide": true},
    {"type": "text", "x": 130, "y": 136, "w": 70, "text": "FIRMA Y SELLO DEL DIRECTOR TÉCNICO", "size": 5.5, "guide": true},
    {"type": "field", "name": "Titular", "x": 28.5, "y": 29.8, "w": 120, "path": "owner.full_name", "size": 11, "font": "serif", "upper": true},
    {"type": "field", "name": "Domicilio", "x": 31.5, "y": 38.4, "w": 118, "path": "owner.address", "size": 10, "font": "serif", "upper": true},
    {"type": "field", "name": "Documento del titular", "x": 167, "y": 38.4, "w": 37, "path": "owner.doc_number", "size": 10, "font": "serif", "format": "doc"},
    {"type": "field", "name": "Provincia", "x": 31.5, "y": 46.9, "w": 82, "path": "owner.province", "size": 10, "font": "serif", "upper": true},
    {"type": "field", "name": "Localidad", "x": 137, "y": 45.4, "w": 67, "path": "owner.city", "size": 10, "font": "serif", "upper": true},
    {"type": "field", "name": "Código postal", "x": 141, "y": 53.4, "w": 40, "path": "owner.postal_code", "size": 9, "font": "serif"},
    {"type": "field", "name": "Dominio", "x": 32.5, "y": 59.6, "w": 38, "path": "vehicle.plate", "size": 12, "font": "serif", "weight": "700", "format": "plain"},
    {"type": "field", "name": "Marca del vehículo", "x": 87, "y": 60.3, "w": 42, "path": "vehicle.brand", "size": 10, "font": "serif", "upper": true},
    {"type": "field", "name": "Modelo", "x": 142.5, "y": 58.6, "w": 37, "path": "vehicle.model", "size": 8.5, "font": "serif", "upper": true},
    {"type": "field", "name": "Año", "x": 188, "y": 60.3, "w": 16, "path": "vehicle.year", "size": 10, "font": "serif"},
    {"type": "field", "name": "Marca del motor", "x": 30.5, "y": 73.3, "w": 40, "path": "vehicle.engine_brand", "size": 10, "font": "serif", "upper": true},
    {"type": "field", "name": "Número de motor", "x": 85.5, "y": 73.3, "w": 62, "path": "vehicle.engine_number", "size": 10, "font": "serif"},
    {"type": "field", "name": "Combustible", "x": 161.5, "y": 73.3, "w": 43, "path": "vehicle.fuel", "size": 10, "font": "serif", "upper": true},
    {"type": "field", "name": "Marca de la carrocería", "x": 32.5, "y": 86.3, "w": 38, "path": "vehicle.body_brand", "size": 10, "font": "serif", "upper": true},
    {"type": "field", "name": "Número de chasis", "x": 85, "y": 86.3, "w": 62, "path": "vehicle.chassis_number", "size": 10, "font": "serif"},
    {"type": "field", "name": "Tipo de carrocería", "x": 158.5, "y": 86.3, "w": 46, "path": "vehicle.body_type", "size": 10, "font": "serif", "upper": true},
    {"type": "field", "name": "Número de oblea", "x": 35.5, "y": 100.6, "w": 35, "path": "documents.oblea", "size": 10, "font": "serif"},
    {"type": "field", "name": "Fecha de revisión", "x": 106, "y": 100.6, "w": 30, "path": "inspection.business_date", "size": 10, "font": "serif", "format": "date_dash"},
    {"type": "field", "name": "Fecha de vencimiento", "x": 172, "y": 100.2, "w": 33, "path": "inspection.valid_until", "size": 11, "font": "serif", "weight": "700", "format": "date_dash"},
    {"type": "field", "name": "Usuario", "x": 40, "y": 119, "w": 90, "path": "driver.full_name", "size": 11, "font": "serif", "upper": true},
    {"type": "field", "name": "Documento del usuario", "x": 39.5, "y": 126, "w": 60, "path": "driver.doc_number", "size": 10, "font": "serif", "format": "doc"}
  ],
  "back": [
    {"type": "photo", "name": "Foto del vehículo", "x": 48, "y": 10, "w": 95, "h": 64},
    {"type": "text", "name": "Texto de validez", "x": 22, "y": 74, "w": 64, "text": "VÁLIDO EN CUALQUIER JURISDICCIÓN DEL PAÍS, EN USO PARTICULAR. LEY 24449", "size": 8.5, "weight": "700", "align": "center", "rotate": -90, "font": "serif"},
    {"type": "text", "name": "Nombre de la planta", "x": 10, "y": 77, "w": 190, "text": "{plant.nombre}", "size": 11, "align": "center", "upper": true, "font": "serif"},
    {"type": "text", "name": "Fecha y dominio", "x": 10, "y": 86, "w": 190, "text": "FECHA REVISIÓN {inspection.business_date:date_dash}   DOMINIO {vehicle.plate:plain}", "size": 11, "align": "center", "font": "serif"},
    {"type": "text", "name": "Título de observación", "x": 8, "y": 96, "w": 60, "text": "OBSERVACIÓN:", "size": 10, "font": "serif"},
    {"type": "field", "name": "Observación", "x": 8, "y": 102, "w": 194, "path": "inspection.observations", "size": 9, "font": "serif", "empty": "S/N"}
  ]
}'::jsonb
from public.document_kinds where code = 'formulario';

-- -----------------------------------------------------------------------------
-- Historial de 45 días (inserción directa, coherente: cobros, caja y cierres).
-- -----------------------------------------------------------------------------
do $$
declare
  v_today date := private.business_date();
  v_day date;
  v_n integer;
  v_i integer;
  v_users uuid[] := array['00000000-0000-4000-a000-000000000003', '00000000-0000-4000-a000-000000000004',
                          '00000000-0000-4000-a000-000000000002']::uuid[];
  v_first text[] := array['Juan', 'María', 'Carlos', 'Ana', 'Lucas', 'Valentina', 'Jorge', 'Paula', 'Nicolás', 'Florencia',
                          'Gustavo', 'Romina', 'Hernán', 'Camila', 'Federico', 'Silvina', 'Matías', 'Daniela'];
  v_last text[] := array['Gómez', 'Rodríguez', 'López', 'Fernández', 'Martínez', 'Pereyra', 'Sosa', 'Álvarez', 'Romero',
                         'Torres', 'Castro', 'Quiroga', 'Moyano', 'Bustos', 'Oviedo', 'Luna'];
  v_brands text[][] := array[['Volkswagen', 'Gol Trend'], ['Fiat', 'Cronos'], ['Toyota', 'Hilux'], ['Renault', 'Kangoo'],
                             ['Chevrolet', 'Onix'], ['Peugeot', '208'], ['Ford', 'Ranger'], ['Honda', 'Wave 110'],
                             ['Motomel', 'Blitz 110'], ['Mercedes-Benz', 'Sprinter'], ['Iveco', 'Tector']];
  v_cat record;
  v_person uuid; v_vehicle uuid; v_insp uuid; v_pay uuid; v_line uuid;
  v_result text; v_user uuid; v_amount bigint; v_method text; v_r double precision;
  v_session uuid; v_box uuid := (select id from public.cash_boxes where code = 'principal');
  v_opening bigint := 8000000; v_expected bigint; v_plate text; v_b integer; v_cat_code text;
  v_at timestamptz;
begin
  perform setseed(0.42);
  for v_day in select d::date from generate_series(v_today - 45, v_today - 1, interval '1 day') d loop
    continue when extract(isodow from v_day) = 7;
    v_n := 12 + floor(random() * 16)::integer + case when extract(isodow from v_day) in (1, 5) then 6 else 0 end;
    insert into public.cash_sessions (box_id, business_date, opening_cents, opening_source, opened_by, opened_at)
    values (v_box, v_day, v_opening, case when v_day = v_today - 45 then 'inicial' else 'arrastre' end, v_users[3],
            (v_day + time '08:00') at time zone 'America/Argentina/Cordoba')
    returning id into v_session;

    for v_i in 1..v_n loop
      v_r := random();
      v_cat_code := case when v_r < 0.62 then 'AUTO' when v_r < 0.77 then 'MOTO' when v_r < 0.92 then 'UTIL'
                         when v_r < 0.97 then 'CARGA' else 'PASAJ' end;
      select c.id, c.validity_months into v_cat from public.vehicle_categories c where c.code = v_cat_code;
      v_b := case v_cat_code when 'MOTO' then 8 + floor(random() * 2)::integer when 'CARGA' then 11 when 'PASAJ' then 10
                             when 'UTIL' then (array[3, 4, 7])[1 + floor(random() * 3)::integer] else 1 + floor(random() * 6)::integer end;
      v_user := v_users[1 + floor(random() * 3)::integer];
      v_at := (v_day + time '08:30' + make_interval(mins => (v_i * 480 / v_n)::integer)) at time zone 'America/Argentina/Cordoba';
      v_plate := case when random() < 0.55
                   then chr(65 + floor(random() * 26)::integer) || chr(65 + floor(random() * 26)::integer)
                        || lpad(floor(random() * 1000)::text, 3, '0')
                        || chr(65 + floor(random() * 26)::integer) || chr(65 + floor(random() * 26)::integer)
                   else chr(65 + floor(random() * 26)::integer) || chr(65 + floor(random() * 26)::integer)
                        || chr(65 + floor(random() * 26)::integer) || lpad(floor(random() * 1000)::text, 3, '0') end;
      continue when exists (select 1 from public.vehicles where plate = v_plate);

      insert into public.persons (doc_number, full_name, phone)
      values (lpad((20000000 + floor(random() * 25000000))::text, 8, '0'),
              v_first[1 + floor(random() * array_length(v_first, 1))::integer] || ' ' ||
              v_last[1 + floor(random() * array_length(v_last, 1))::integer],
              case when random() < 0.8 then '351' || lpad(floor(random() * 10000000)::text, 7, '0') end)
      on conflict (doc_type, doc_number) do nothing
      returning id into v_person;
      continue when v_person is null;

      insert into public.vehicles (plate, brand, model, year, chassis_number, engine_number, category_id, owner_person_id)
      values (v_plate, v_brands[v_b][1], v_brands[v_b][2], 2008 + floor(random() * 17)::integer,
              upper(substr(md5(random()::text), 1, 17)), upper(substr(md5(random()::text), 1, 10)), v_cat.id, v_person)
      returning id into v_vehicle;

      v_r := random();
      v_result := case when v_r < 0.78 then 'aprobado' when v_r < 0.94 then 'condicional' else 'rechazado' end;
      v_amount := (private.current_tariff(v_cat.id, 'inspeccion', v_day)).amount_cents;

      insert into public.inspections (vehicle_id, owner_person_id, vehicle_snapshot, owner_snapshot, category_id, tariff_id,
                                      amount_cents, line_id, inspector_id, status, result, result_at, result_by,
                                      valid_until, reinspection_deadline, business_date, created_by, created_at,
                                      finalized_at, finalized_by)
      select v_vehicle, v_person,
             jsonb_build_object('plate', v.plate, 'brand', v.brand, 'model', v.model, 'year', v.year,
                                'chassis_number', v.chassis_number, 'engine_number', v.engine_number),
             jsonb_build_object('doc_type', pe.doc_type, 'doc_number', pe.doc_number, 'full_name', pe.full_name, 'phone', pe.phone),
             v_cat.id, (private.current_tariff(v_cat.id, 'inspeccion', v_day)).id, v_amount,
             (select id from public.inspection_lines order by random() limit 1), v_user, 'finalizada', v_result,
             v_at + interval '20 minutes', v_user,
             case when v_result = 'aprobado' then (v_day + make_interval(months => v_cat.validity_months))::date end,
             case v_result when 'condicional' then v_day + 30 when 'rechazado' then v_day + 60 end,
             v_day, v_user, v_at, v_at + interval '25 minutes', v_user
      from public.vehicles v join public.persons pe on pe.id = v.owner_person_id where v.id = v_vehicle
      returning id into v_insp;

      if v_result <> 'aprobado' then
        insert into public.inspection_defects (inspection_id, catalog_id, description)
        select v_insp, d.id, d.description from public.defect_catalog d order by random() limit 1 + floor(random() * 2)::integer;
      end if;

      insert into public.payments (origin, inspection_id, business_date, total_cents, created_by, created_at)
      values ('verificacion', v_insp, v_day, v_amount, v_user, v_at + interval '25 minutes') returning id into v_pay;

      v_r := random();
      v_method := case when v_r < 0.46 then 'efectivo' when v_r < 0.78 then 'transferencia'
                       when v_r < 0.95 then 'tarjeta' else 'cuenta_corriente' end;
      insert into public.payment_lines (payment_id, method_id, plan_id, customer_account_id, amount_cents, settlement_status,
                                        settled_on, business_date, created_by, created_at)
      select v_pay, m.id,
             case when m.code = 'tarjeta' then (select f.id from public.financing_plans f where f.method_id = m.id order by random() limit 1) end,
             case when m.code = 'cuenta_corriente' then (select a.id from public.customer_accounts a order by random() limit 1) end,
             v_amount,
             case when m.requires_settlement then (case when v_day < v_today - 3 then 'acreditado' else 'pendiente' end) else 'no_aplica' end,
             case when m.requires_settlement and v_day < v_today - 3 then v_day + 2 end,
             v_day, v_user, v_at + interval '25 minutes'
      from public.payment_methods m where m.code = v_method
      returning id into v_line;

      if v_method = 'efectivo' then
        insert into public.cash_movements (box_id, session_id, business_date, kind, amount_cents, payment_line_id, description, created_by, created_at)
        values (v_box, v_session, v_day, 'cobro', v_amount, v_line, 'Cobro verificación (demo)', v_user, v_at + interval '25 minutes');
      elsif v_method = 'cuenta_corriente' then
        insert into public.account_entries (account_id, business_date, kind, amount_cents, payment_id, payment_line_id, description, created_by)
        select l.customer_account_id, v_day, 'cargo', v_amount, v_pay, v_line, 'Verificación (demo)', v_user
        from public.payment_lines l where l.id = v_line;
      end if;
    end loop;

    -- Depósito bancario dos veces por semana; cierre con arqueo exacto.
    v_expected := private.session_expected(v_session);
    if extract(isodow from v_day) in (2, 5) and v_expected > 20000000 then
      insert into public.cash_movements (box_id, session_id, business_date, kind, amount_cents, bank_account_id, description, created_by)
      values (v_box, v_session, v_day, 'deposito_bancario', -(v_expected - 8000000),
              (select id from public.bank_accounts limit 1), 'Depósito bancario (demo)', v_users[3]);
      v_expected := private.session_expected(v_session);
    end if;
    update public.cash_sessions
       set status = 'cerrada', expected_cents = v_expected, counted_cents = v_expected, difference_cents = 0,
           closed_by = v_users[3], closed_at = (v_day + time '18:30') at time zone 'America/Argentina/Cordoba'
     where id = v_session;
    v_opening := v_expected;
  end loop;

  -- Gastos del período (sin efectivo, para no alterar los arqueos cerrados).
  insert into public.expenses (business_date, category_id, amount_cents, description, payment_method_id, created_by)
  select v_today - g * 6, c.id, (1500000 + floor(random() * 9000000))::bigint, 'Gasto de demostración',
         (select id from public.payment_methods where code = 'transferencia'), v_users[3]
  from generate_series(1, 7) g
  join public.expense_categories c on c.code = (array['insumos', 'servicios', 'mantenimiento', 'documentacion'])[1 + g % 4];
end $$;

-- -----------------------------------------------------------------------------
-- Jornada de hoy usando las RPC reales (mismas reglas que producción).
-- -----------------------------------------------------------------------------
do $$
declare
  v_worker text := '{"sub": "00000000-0000-4000-a000-000000000003", "role": "authenticated"}';
  v_worker2 text := '{"sub": "00000000-0000-4000-a000-000000000004", "role": "authenticated"}';
  v_cat jsonb;
  v_r jsonb;
  v_cash uuid := (select id from public.payment_methods where code = 'efectivo');
  v_transfer uuid := (select id from public.payment_methods where code = 'transferencia');
  v_card uuid := (select id from public.payment_methods where code = 'tarjeta');
  v_debit uuid := (select f.id from public.financing_plans f where f.code = 'debito');
  v_auto uuid := (select id from public.vehicle_categories where code = 'AUTO');
  v_moto uuid := (select id from public.vehicle_categories where code = 'MOTO');
  v_util uuid := (select id from public.vehicle_categories where code = 'UTIL');
  v_line1 uuid := (select id from public.inspection_lines where code = 'L1');
  v_defect uuid := (select id from public.defect_catalog where code = 'LUZ-01');
begin
  perform set_config('request.jwt.claims', v_worker, true);

  v_r := public.inspection_create(jsonb_build_object('plate', 'AE482KD', 'category_id', v_auto, 'line_id', v_line1,
           'vehicle', jsonb_build_object('brand', 'Fiat', 'model', 'Cronos', 'year', 2021, 'chassis_number', '8AP359A1XMU123456', 'engine_number', '55282328',
                                          'fuel', 'Nafta', 'body_type', 'Sedán 4 puertas'),
           'owner', jsonb_build_object('doc_number', '30111222', 'full_name', 'Gabriela Ortiz', 'phone', '3515123456',
                                        'address', 'Calle de ejemplo 123', 'city', 'Córdoba', 'province', 'Córdoba', 'postal_code', '5000'),
           'whatsapp_consent', true));
  perform public.inspection_record_result(jsonb_build_object('id', v_r ->> 'id', 'result', 'aprobado'));
  perform public.inspection_finalize(jsonb_build_object('id', v_r ->> 'id', 'idempotency_key', gen_random_uuid(),
           'lines', jsonb_build_array(jsonb_build_object('method_id', v_cash, 'amount_cents', v_r -> 'amount_cents'))));

  v_r := public.inspection_create(jsonb_build_object('plate', 'OKL913', 'category_id', v_auto, 'line_id', v_line1,
           'vehicle', jsonb_build_object('brand', 'Volkswagen', 'model', 'Suran', 'year', 2014),
           'owner', jsonb_build_object('doc_number', '27444555', 'full_name', 'Ricardo Vélez', 'phone', '3516654321')));
  perform public.inspection_record_result(jsonb_build_object('id', v_r ->> 'id', 'result', 'condicional',
           'defects', jsonb_build_array(jsonb_build_object('catalog_id', v_defect)), 'observations', 'Regular luces y volver.'));
  perform public.inspection_finalize(jsonb_build_object('id', v_r ->> 'id', 'idempotency_key', gen_random_uuid(),
           'lines', jsonb_build_array(
             jsonb_build_object('method_id', v_cash, 'amount_cents', 2000000),
             jsonb_build_object('method_id', v_transfer, 'amount_cents', (v_r ->> 'amount_cents')::bigint - 2000000, 'reference', 'Op. 88412'))));

  v_r := public.inspection_create(jsonb_build_object('plate', 'A123BCD', 'category_id', v_moto,
           'vehicle', jsonb_build_object('brand', 'Honda', 'model', 'Wave 110', 'year', 2019),
           'owner', jsonb_build_object('doc_number', '40999888', 'full_name', 'Tomás Aguirre')));
  perform public.inspection_record_result(jsonb_build_object('id', v_r ->> 'id', 'result', 'aprobado'));
  perform public.inspection_finalize(jsonb_build_object('id', v_r ->> 'id', 'idempotency_key', gen_random_uuid(),
           'lines', jsonb_build_array(jsonb_build_object('method_id', v_card, 'plan_id', v_debit, 'amount_cents', v_r -> 'amount_cents'))));

  -- Pendiente de cobro (Mis pendientes).
  v_r := public.inspection_create(jsonb_build_object('plate', 'AD551PL', 'category_id', v_util,
           'vehicle', jsonb_build_object('brand', 'Toyota', 'model', 'Hilux', 'year', 2020),
           'owner', jsonb_build_object('doc_number', '33222111', 'full_name', 'Mónica Ledesma', 'phone', '3517001234')));
  perform public.inspection_record_result(jsonb_build_object('id', v_r ->> 'id', 'result', 'aprobado'));

  -- En inspección.
  perform public.inspection_create(jsonb_build_object('plate', 'PQR456', 'category_id', v_auto,
           'vehicle', jsonb_build_object('brand', 'Renault', 'model', 'Clio', 'year', 2012),
           'owner', jsonb_build_object('doc_number', '22333444', 'full_name', 'Alberto Funes')));

  perform set_config('request.jwt.claims', v_worker2, true);
  v_r := public.inspection_create(jsonb_build_object('plate', 'AF019TR', 'category_id', v_auto,
           'vehicle', jsonb_build_object('brand', 'Chevrolet', 'model', 'Onix', 'year', 2022),
           'owner', jsonb_build_object('doc_number', '35666777', 'full_name', 'Lucía Bazán', 'phone', '3518889900')));
  perform public.inspection_record_result(jsonb_build_object('id', v_r ->> 'id', 'result', 'aprobado'));
  perform public.inspection_finalize(jsonb_build_object('id', v_r ->> 'id', 'idempotency_key', gen_random_uuid(),
           'lines', jsonb_build_array(jsonb_build_object('method_id', v_transfer, 'amount_cents', v_r -> 'amount_cents', 'reference', 'Op. 90122'))));

  -- Pagos de cuentas corrientes registrados hoy por el gerente (mitad de la deuda).
  perform set_config('request.jwt.claims', '{"sub": "00000000-0000-4000-a000-000000000002", "role": "authenticated"}', true);
  perform public.account_payment_create(jsonb_build_object('account_id', x.account_id, 'method_id', v_transfer,
            'amount_cents', x.balance / 2, 'reference', 'Op. 90355', 'idempotency_key', gen_random_uuid()))
  from (select account_id, sum(amount_cents)::bigint as balance from public.account_entries group by account_id) x
  where x.balance > 1;

  -- Entrega al jefe, fondo de caja chica y gastos sin rendir.
  perform public.cash_movement_create('{"kind": "entrega_jefe", "amount_cents": 15000000, "description": "Entrega de la mañana"}');
  perform public.cash_movement_create('{"kind": "transferencia_entre_cajas", "target_box_code": "caja_chica", "amount_cents": 6000000, "description": "Fondo de caja chica"}');
  perform public.expense_create(jsonb_build_object('category_id', (select id from public.expense_categories where code = 'insumos'),
            'payment_method_id', v_cash, 'amount_cents', 850000, 'description', 'Resmas y biromes', 'box_code', 'caja_chica'));
  perform public.expense_create(jsonb_build_object('category_id', (select id from public.expense_categories where code = 'mantenimiento'),
            'payment_method_id', v_cash, 'amount_cents', 1240000, 'description', 'Focos para la línea 1', 'box_code', 'caja_chica'));

  -- Pagos: uno mensual, uno vencido y uno ya pagado por transferencia.
  perform public.obligation_save(jsonb_build_object('name', 'Internet y telefonía', 'category_id', (select id from public.expense_categories where code = 'servicios'),
            'amount_cents', 7800000, 'due_on', private.business_date() + 5, 'every_months', 1));
  perform public.obligation_save(jsonb_build_object('name', 'Servicio de limpieza', 'category_id', (select id from public.expense_categories where code = 'servicios'),
            'due_on', private.business_date() - 3, 'notes', 'Esperando la factura'));
  v_r := public.obligation_save(jsonb_build_object('name', 'Calibración de equipos', 'category_id', (select id from public.expense_categories where code = 'mantenimiento'),
            'amount_cents', 9500000, 'due_on', private.business_date() - 1));
  perform public.obligation_pay(jsonb_build_object('id', v_r ->> 'id', 'payment_method_id', v_transfer, 'amount_cents', 9500000));

  perform set_config('request.jwt.claims', '', true);
end $$;
