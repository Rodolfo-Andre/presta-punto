# Contexto del proyecto — PrestaPunto

**Estado actual:** MVP en construcción. Specs 001 a 007 implementadas, aprobadas y cerradas.

## Objetivo
Aplicación web para gestionar préstamos de dinero con orden, integridad de la información y trazabilidad de las operaciones.

## Usuarios
Un único usuario: el prestamista, con un único rol. Las personas registradas son prestatarios.

## Alcance del MVP
| Módulo | Contenido |
|---|---|
| M1 Auth y base | Inicio de sesión, layout, manejo de errores, RLS |
| M2 Personas | Alta, edición, consulta y baja lógica; historial de préstamos |
| M3 Préstamos | Registro, edición, anulación, interés mensual, vencimiento opcional, beneficiarios, saldo y estados |
| M4 Pagos | Registro, anulación, actualización automática del saldo |
| M5 Reportes y dashboard | Indicadores, filtros por fecha, persona y estado, gráficos y tablas |
| M6 Catálogos | Mantenimiento de tipos de catálogo, metadatos y desactivación |

**Transversal:** sistema visual verde y modo claro/oscuro persistente (spec 007).

**Fuera del MVP:** interés compuesto, interés moratorio, cronograma de cuotas, varios roles, varias organizaciones.

## Decisiones de negocio aprobadas
| ID | Decisión |
|---|---|
| D1, D2 | Un prestamista, un solo rol |
| D3 | Interés mensual sobre el capital pendiente; porcentaje o monto fijo mensual (specs 008 y 009) |
| D5 | Modalidad informativa: solo «Pago libre»; «Pago único» queda inactiva (RN-23 v2) |
| D6 | Pagos se aplican primero al interés y luego al capital |
| D7 | Sin interés moratorio |
| D8 | Cancelado = pagado en su totalidad; Anulado = registrado por error |
| D9 | Vencido se deriva de la fecha límite y el saldo |
| D10 | Una moneda por préstamo; `numeric(14,2)` |
| D11 | Los pagos no se borran ni editan: se anulan |
| D12 | Con pagos vigentes se bloquean monto, tasa, moneda y desembolso |
| D13 | No se da de baja a una persona con préstamos con saldo |
| D14 | Documento de identidad opcional y protegido |
| D15 | No se aceptan pagos mayores al saldo |
| D16 | Fecha límite obligatoria |
| D17 | Un préstamo se anula solo tras anular sus pagos vigentes |
| D18 | La modalidad de pago es informativa |
| D19 | `today()` es la única fuente de la fecha actual para vencimientos, con zona horaria `America/Lima`; locale de la interfaz `es-PE` |
| Tabla maestra | Enfoque híbrido: catálogos para desplegables; estados con lógica como valores fijos |
| Nombres | Inglés para tablas, columnas, funciones, archivos y código; comentarios, documentación e interfaz en español (ADR 0006) |
| Entorno | Supabase en la nube, sin Docker; pruebas de base de datos con `psql` (ADR 0007) |
| Interfaz | `docs/UI_GUIDELINES.md` aprobada: preset Aura con paleta verde, tipografía Inter y modo claro/oscuro persistente; `frontend-design` subordinada a la guía |

## Pendiente
- Política de copias de seguridad y proyecto de producción.

Monedas y tipos de documento ya decididos: solo PEN y solo DNI (PA-01 y PA-02 de `specs/001-auth-base/spec.md`).
