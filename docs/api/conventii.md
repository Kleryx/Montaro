# Convențiile API-ului Montaro

Toate modulele urmează aceste reguli. Rezumatul lor e și în `AGENTS.md` (secțiunea „API”).

## Adrese și format

- Toate rutele sunt sub `/api/v1`. Specificația OpenAPI: `/api/v1/openapi.json`; documentația: `/api/docs`.
- JSON cu chei în `snake_case`.
- Unități SI: metri, secunde, grade Celsius, km/h. Numele câmpului spune unitatea: `length_m`, `duration_s`.
- Coordonate GeoJSON, mereu `[lon, lat]`.
- Timpi ISO 8601 în UTC: `"2026-07-14T06:30:00Z"`.
- `null` înseamnă „necunoscut”. Nu folosim `0` sau `""` pentru date lipsă.

```json
{
  "slug": "busteni-cabana-caraiman",
  "length_m": 1900,
  "ascent_m": null,
  "start": { "type": "Point", "coordinates": [25.457, 45.404] }
}
```

## Erori

Orice eroare are aceeași formă:

```json
{ "error": { "code": "not_found", "message": "Trail not found.", "details": {} } }
```

| Cod | Status | Când |
| --- | --- | --- |
| `validation_error` | 422 | Date invalide; `details.fields` = `[{"field", "issue"}]` |
| `not_found` | 404 | Resursa nu există |
| `unauthorized` | 401 | Lipsește autentificarea |
| `forbidden` | 403 | Lipsește un rol sau dreptul asupra resursei |
| `csrf_failed` | 403 | Cerere cu cookie de sesiune fără antetul `X-CSRF-Token` corect |
| `rate_limited` | 429 | Prea multe cereri; antetul `Retry-After` spune câte secunde |
| `conflict` | 409 | Starea actuală nu permite operația |
| `provider_not_configured` | 503 | Un serviciu extern nu e configurat |
| `provider_unavailable` | 502 sau 503 | Un serviciu extern nu răspunde |
| `provider_quota_exceeded` | 503 | Cota unui serviciu extern e consumată |
| `internal_error` | 500 | Eroare neprevăzută; răspunsul nu conține detalii interne |

```json
{
  "error": {
    "code": "validation_error",
    "message": "The request is not valid.",
    "details": { "fields": [{ "field": "limit", "issue": "less_than_equal" }] }
  }
}
```

Un serviciu extern neconfigurat nu produce niciodată un rezultat inventat: răspunsul e `503 provider_not_configured`.

## Paginare

Listele folosesc un cursor opac:

- parametri: `limit` (implicit 20, maximum 100) și `cursor`;
- răspuns: `{"items": [...], "next_cursor": "eyJrIjoiMjAyNi0wNy0xNCIsImlkIjoiYWJjIn0"}`;
- `next_cursor` e `null` pe ultima pagină. Un cursor invalid dă `422 validation_error` cu câmpul `cursor`.

## Antete

- `X-Request-ID`: trimis de client (UUID) sau generat de server, întors în fiecare răspuns și scris în loguri.
- `X-CSRF-Token`: obligatoriu la `POST`, `PUT`, `PATCH`, `DELETE` când cererea are cookie-ul `montaro_session`; trebuie să fie egal cu cookie-ul `montaro_csrf`.
- `Retry-After`: la `429`.

## Confidențialitate

- Ce creează utilizatorii e privat implicit (`visibility: "private"`); celelalte valori sunt `link` și `public`.
- Logurile nu conțin e-mailuri, parole, tokenuri sau coordonate.
- Jurnalul de audit păstrează doar prefixul IP-ului (/24 IPv4, /48 IPv6).
