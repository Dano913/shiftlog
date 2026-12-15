# ShiftLog — Turnos Laborales, Avisos y Análisis IA de Nóminas

Mini-aplicación PWA independiente y agnóstica (PC + Móvil) alojada en **GitHub Pages** (`https://dano913.github.io/shiftlog/`).

Conectada mediante un **único GitHub Gist privado** (`turnos_nominas.json`) con tu app padre de Finanzas (**CashLog**):

1. **📅 Cuadrante de Turnos y Avisos:**
   - Programa los turnos que vas cogiendo (Mañana, Tarde, Noche, Partido, Extra, Guardia).
   - Calcula automáticamente horas totales, **horas nocturnas (22:00–06:00)**, festivos y estimación salarial según tus tarifas personales.
   - **Recordatorios reales:** notificaciones del navegador/PWA y exportación directa `.ics` (Google Calendar / Apple Calendar) con alarma `VALARM` nativa incluida.

2. **💼 Nóminas Mensuales con Análisis IA:**
   - Sube tu nómina en PDF o imagen y analízala con tu clave IA (**Groq `gsk_*`**, **Gemini `AIza*`/`AQ.*`**, **OpenRouter**, **OpenAI**) o lector PDF local.
   - Desglosa automáticamente **Salario Bruto, Neto, IRPF (€ y %), Seguridad Social, horas trabajadas, pluses (nocturnidad, festivos, extras, complementos)** y calcula tu **precio real por hora (`€/h bruta` y `€/h neta`)**.

## Desarrollo y Publicación

```bash
npm install
npm run dev
./publicar.sh
```
