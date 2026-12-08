# Notificaciones: cómo funcionan y sus límites

> **No hay garantía al 100 %.** La app programa notificaciones locales del sistema y hace todo lo que el sistema operativo permite para que lleguen a tiempo con la app cerrada. Aun así, algunos fabricantes, modos de ahorro o ajustes del usuario pueden retrasarlas o bloquearlas. Este documento explica qué hace la app y qué no puede controlar.

## Cómo se programan

- Cada aparición de un recordatorio es una notificación **local** programada en el sistema con fecha exacta (`expo-notifications`, trigger `DATE`). No depende de internet ni de ningún servidor.
- **Ventana deslizante**: se programan las apariciones de los próximos 60 días (como máximo 60 por recordatorio), ordenadas por fecha y hasta el límite de la plataforma:
  - **Android**: 300 (el sistema permite unas 500 alarmas por app; dejamos margen).
  - **iOS**: 60 (iOS solo admite **64** notificaciones locales pendientes por app).
- **Reconciliación**: cada notificación tiene un identificador determinista (`rem:<id>:<fecha>T<hora>:<hash>`). Al sincronizar, la app cancela solo las que sobran o han cambiado y programa las que faltan. Así editar, completar o borrar un recordatorio cancela y actualiza sus avisos sin duplicados.
- **Cuándo se resincroniza**: al abrir la app, al volver a primer plano, tras cada cambio, al cambiar ajustes de sonido, vibración o alarma, y en segundo plano mediante `expo-background-task` (intervalo mínimo de 6 h, que el sistema decide cuándo ejecutar).
- **Acciones en la notificación**: "Completar" y "Posponer 10 min". Completar solo afecta a la aparición notificada (si ya se completó desde otro sitio, no hace nada).

## Android

| Aspecto | Qué hace la app | Límite |
|---|---|---|
| Permiso de notificaciones (Android 13+) | Lo pide y muestra su estado en Ajustes → Notificaciones | Si el usuario lo deniega, no hay avisos |
| Alarmas exactas (Android 12+) | Pide `SCHEDULE_EXACT_ALARM` y abre el ajuste del sistema | Sin este permiso, Android puede retrasar los avisos varios minutos (modo Doze) |
| Modo "alarma" | Opción en Ajustes, siempre activa en prioridad *Urgente*: usa `setAlarmClock`, el modo más fiable | Muestra un icono de alarma en la barra de estado |
| Canales | 4 canales (sonido+vibración, solo sonido, solo vibración, silencioso), importancia alta | El usuario puede cambiar cada canal desde los ajustes del sistema, y eso tiene prioridad sobre la app |
| Reinicio del teléfono | `expo-notifications` incluye un receptor `BOOT_COMPLETED` / `MY_PACKAGE_REPLACED` que reprograma los avisos guardados. La app vuelve a reconciliar al abrirse | En algunos fabricantes el receptor no se ejecuta hasta que el usuario abre la app una vez |
| Optimización de batería | Enlace directo al ajuste del sistema para excluir la app | Xiaomi (MIUI/HyperOS), Huawei (EMUI), Oppo/Realme (ColorOS), Vivo, OnePlus y algunos Samsung tienen gestores propios ("inicio automático", "apps en suspensión"). Hay que configurarlos a mano; ver <https://dontkillmyapp.com> |
| Forzar detención | — | Si el usuario pulsa "Forzar detención", Android **cancela todas las alarmas** de la app hasta que se vuelva a abrir |
| No molestar | — | Las notificaciones se silencian salvo que el usuario permita la app en "No molestar" |

No se usa `USE_EXACT_ALARM` (Google Play lo reserva a apps de alarma o calendario) ni un servicio en primer plano permanente.

## iOS

| Aspecto | Límite |
|---|---|
| Máximo de notificaciones pendientes | **64** por app. Con muchos recordatorios recurrentes, solo se programan los más próximos; el resto se programa al abrir la app o cuando iOS ejecute la tarea en segundo plano |
| Tarea en segundo plano | iOS decide si y cuándo la ejecuta (según uso, batería, etc.). Puede no ejecutarse durante días si la app no se usa |
| Concentración / No molestar | Silencia las notificaciones salvo que la app esté permitida. No se usan *Critical Alerts* porque requieren un permiso especial de Apple |
| Sonido | Sonido por defecto del sistema. El modo silencio del iPhone lo silencia |
| Resumen programado | Si el usuario lo activa, las notificaciones pueden agruparse y entregarse más tarde |
| Reinicio | Las notificaciones programadas sobreviven al reinicio (las gestiona el sistema) |

## Diagnóstico en la app

**Ajustes → Notificaciones** muestra el estado de cada permiso, el número de avisos programados, la próxima notificación y el último error de sincronización. Tiene además botones para **enviar una notificación de prueba** (en 15 s; cierra la app para comprobarlo) y para **reprogramar todo**.

## Recomendaciones para el usuario

1. Conceder notificaciones y "Alarmas y recordatorios" (Android 12+).
2. Excluir la app de la optimización de batería y, en Xiaomi, Huawei y similares, activar "Inicio automático".
3. Para avisos críticos, usar la prioridad *Urgente* o el modo alarma.
4. Abrir la app de vez en cuando (sobre todo en iOS con muchos recurrentes) para renovar la ventana de avisos.

## Checklist de prueba en un dispositivo real

1. Instala el APK y concede notificaciones y alarmas exactas.
2. **Ajustes → Notificaciones → Enviar prueba**, y cierra la app (deslízala fuera de recientes). Debe sonar y vibrar a los 15 s.
3. Crea un recordatorio para dentro de 2 minutos, bloquea la pantalla y espera.
4. Crea un recurrente diario, complétalo desde la notificación y comprueba que la siguiente aparición queda programada (diagnóstico → próxima notificación).
5. Edita la hora de un recordatorio y comprueba que solo llega el aviso nuevo; bórralo y comprueba que no llega nada.
6. Programa uno para dentro de 10 minutos, **reinicia el teléfono** sin abrir la app y espera.
7. Desactiva sonido y vibración en Ajustes y repite el paso 2 (debe llegar en silencio).
8. Repite los pasos 3 y 6 con el ahorro de batería activado y, si es posible, en un Xiaomi, Huawei o Samsung.
