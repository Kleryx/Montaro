# Șablon: la pornire, serviciul `alertmanager` înlocuiește variabilele din .env.
global:
  smtp_smarthost: "@SMTP_HOST@:@SMTP_PORT@"
  smtp_from: "@MAIL_FROM@"
  smtp_auth_username: "@SMTP_USERNAME@"
  smtp_auth_password: "@SMTP_PASSWORD@"
  smtp_require_tls: @SMTP_START_TLS@

route:
  receiver: ops-email
  group_by: [alertname]
  group_wait: 30s
  group_interval: 5m
  repeat_interval: 4h

receivers:
  - name: ops-email
    email_configs:
      - to: "@MONTARO_OPS_EMAIL@"
        send_resolved: true
        headers:
          Subject: "[Montaro {{ .Status | toUpper }}] {{ .CommonLabels.alertname }}"
        text: |
          {{ range .Alerts }}{{ .Annotations.summary }}
          {{ .Annotations.summary_en }}
          Runbook: {{ .Annotations.runbook }}
          {{ end }}
