# Carga de tendones y articulaciones: plan de funciones

Resumen de lo decidido el 2026-12-12, a partir del chat «Entrenamiento de tendones».
La investigación (fase 1) está en `docs/tendon-load.md`, con cada número marcado como
evidencia o decisión de diseño y sus fuentes. Donde los dos documentos difieren,
manda ese.

## Principios

- **No se llama «entrenamiento de tendones».** Se presenta como lo que es: series por
  tiempo, sostenes pesados y una progresión prudente. No se promete prevenir lesiones
  ni tratar nada.
- **Solo lo que tiene evidencia.** Lo que se extrapola (casi todo el tren superior) se
  marca como tal en la app.
- **No se calcula la «capacidad del tendón».** Desde un móvil no hay datos para hacerlo
  y daría una precisión falsa.
- **No hay suplementos** (vitamina C, colágeno): la evidencia en tendones sanos es débil.
- **La app no diagnostica.** Recoge señales, frena la progresión y sugiere consultar a
  un fisioterapeuta.
- **El RIR/RPE regula al músculo, no al tendón.** Al tendón lo protege la velocidad con
  la que cambia la carga: saltos de peso o volumen, ejercicios nuevos y vueltas tras
  un parón.

## Lo que la app ya hace bien (se mantiene)

- El esfuerzo sube dentro del bloque, de 3 RIR al objetivo.
- La subida de volumen opcional es de una sola serie.
- Máximo de 6 series en los ejercicios principales y 4 en los accesorios.
- Semana de descarga obligatoria en cada bloque.

## 1. Vuelta tras un parón

Tras un parón, la fuerza vuelve rápido porque la parte nerviosa se recupera enseguida,
pero el tendón pierde rigidez sin carga. Es el escenario típico de dolor tendinoso.

**Regla:** se cuentan los días desde la última vez que se hizo el ejercicio. Si pasan
de un umbral, la sugerencia de progresión propone empezar con menos peso y volver al de
antes en 2–3 sesiones.

| Días sin hacer el ejercicio | 1.ª sesión | 2.ª | 3.ª | 4.ª |
| --- | --- | --- | --- | --- |
| Menos de 14 | Normal | — | — | — |
| 14–27 | −10 % | Peso anterior | — | — |
| 28–55 | −20 % | −10 % | Peso anterior | — |
| 56–179 | −30 % | −20 % | −10 % | Peso anterior |
| 180 o más | Se trata como ejercicio nuevo (sección 2) | | | |

Durante toda la rampa se hacen las repeticiones planificadas y se para ahí, aunque
sobren. Los umbrales y porcentajes son decisiones de diseño: ningún estudio ha probado
una reducción para volver a levantar. Lo que los respalda:

- La fuerza se mantiene unas 3 semanas sin entrenar (McMaster 2013), y la ganancia de
  rigidez del tendón desaparece en 1–2 meses (Kubo 2010 y 2012). Ese desfase es el
  riesgo: el peso de antes parece posible antes de que el tendón esté listo.
- Los clínicos señalan las ausencias de más de 2–3 semanas (Malliaras 2015).
- Un parón de gimnasio no es descarga total (sigues andando). Los estudios de reposo
  en cama o inmovilización son el peor caso.

En los ejercicios con el peso corporal se quita primero el peso extra y después
repeticiones; en una máquina asistida se añade el mismo porcentaje de asistencia.

**Hecho (fase 2):** `src/training/loadRamp.ts`.

**Sin migración:** `LastPerformance` ya guarda la fecha de la última sesión.

## 2. Ejercicios nuevos o cambiados

Un ejercicio o una variante nuevos (otro agarre, otro ángulo, más profundidad) cargan
el tendón de una forma a la que no está acostumbrado.

**Regla:** cuenta como nuevo si no tiene historial, o si hace 180 días o más que no se
hace. Esto incluye el que entra con un cambio (*swap*).

- 1.ª sesión: RIR +2 sobre lo planificado.
- 2.ª sesión: RIR +1.
- 3.ª sesión: lo planificado.

Una **variante** (mismo patrón, mismo plano en empujes y tracciones, y mismo músculo
principal que un ejercicio hecho en los últimos 14 días) solo necesita RIR +1 en la primera sesión.

Además está el efecto de la serie repetida (*repeated bout effect*): la primera vez que
se hace un ejercicio produce más daño muscular, y una primera sesión más suave protege
de ello en las siguientes.

## 3. ¿Cambiar la curva de sobrecarga y la periodización?

**No hace falta reescribirla.** El plan se genera por adelantado y no puede saber si
habrá un parón o un cambio de ejercicio. Las dos reglas anteriores se aplican al
**ejecutar** la sesión, sobre lo que dice el plan, y la curva del bloque (RIR, volumen
y descarga) sigue igual. El único cambio en el generador es la plantilla de sostenes
(sección 9).

## 4. Molestia por ejercicio

Es opcional y va **por ejercicio**, no por día.

- Un botón «Molestia» en el ejercicio.
- Si se pulsa, se apuntan tres cosas:
  - **La zona, tocándola en una figura humana.** Es una pantalla propia, porque la
    figura necesita espacio: de frente y de espaldas, con lado izquierdo y derecho, y
    con la zona elegida resaltada. Primero se toca la región (las 9 del cuestionario
    nórdico, más pecho y pierna, con lado) y después, si se quiere, el punto
    concreto (por ejemplo, debajo de la rótula). La lista está en
    `docs/tendon-load.md`, sección 8.
  - **La intensidad:** leve (1–3 de 10), moderada (4–5) o fuerte (6–10), con una
    frase bajo cada botón para que se entienda igual.
  - **Una nota de texto libre.**
- La zona no se limita a lo que trabaja el ejercicio. Una sentadilla puede molestar en
  la muñeca por cómo se sujeta la barra, y eso también se apunta.

## 5. Señales tempranas (modelo del continuo de Cook y Purdam)

El modelo describe tres fases: **reactiva** (reversible si se ajusta la carga),
**desreparación** y **degenerativa**. La app **no puede saber en qué fase está nadie**,
porque eso requiere exploración e imagen. Lo que sí puede hacer es recoger las señales
tempranas, compatibles con la fase reactiva, para reducir la carga a tiempo y que no
vaya a más.

Son fáciles de reconocer:

1. **Dolor localizado en un punto concreto** del tendón, no difuso como el de unas
   agujetas.
2. **Rigidez o dolor por la mañana.**
3. **Dolor al empezar la sesión que desaparece al calentar y vuelve peor al enfriarse
   o al día siguiente.** Es la trampa: el calentamiento lo enmascara.

**Cómo recogerlas** (con botones y una nota opcional, con un «Saltar» siempre visible):

- **Al empezar la sesión:** «¿Rigidez o dolor esta mañana?» y «¿Dolor en un punto
  concreto, no como agujetas?». Si la respuesta es sí, se elige la zona en la figura.
  Solo se pregunta si se apuntó alguna molestia en los últimos 14 días, para no añadir
  pasos a quien no tiene nada (`docs/tendon-load.md`, sección 8). Una molestia nueva se
  apunta desde el ejercicio.
- **Durante la sesión:** la molestia por ejercicio de la sección 4, con «¿Se fue al
  calentar?».
- **En la sesión siguiente:** si la última vez se apuntó una molestia, «Rodilla
  derecha, la última vez: ¿estaba bien a la mañana siguiente?», con «Sí», «No, igual» o
  «No, peor». Se pregunta una vez por zona, aunque molestara en varios ejercicios. Así
  se completa la señal 3, que ocurre en momentos distintos.

Las molestias y las respuestas se guardan con la sesión, como los ejercicios omitidos:
si se descarta el entrenamiento, se pierden.

## 6. ¿Solo guardar los datos o un algoritmo?

**Las dos cosas, por capas:**

1. **Guardar los datos estructurados desde el primer día.** Sin eso no hay ni análisis
   ni reglas.
2. **Reglas simples y explicadas, no un modelo opaco.** La base es el
   *pain-monitoring model* (Silbernagel et al. 2007, confirmado en la fase 1): se
   puede seguir entrenando si el dolor durante el ejercicio no pasa de 5 sobre 10,
   ha desaparecido a la mañana siguiente y no aumenta de una semana a otra. Las
   reglas (detalle en `docs/tendon-load.md`, sección 3):
   - **Leve, o moderada que a la mañana siguiente está bien:** se guarda. Con
     moderada, no se sube peso la próxima vez en esa zona.
   - **Fuerte, no se ha ido a la mañana siguiente, la rigidez de la mañana va a más
     o la misma zona se repite 2 sesiones seguidas:** se congela la progresión en los
     ejercicios que cargan esa zona como principal, y se sugiere −20 % o una serie
     menos.
   - **Sigue tras 14 días con menos carga, o empeora 2 semanas seguidas:** se
     recomienda ver a un fisioterapeuta.
   - **Señales de alarma** (dolor súbito con chasquido, hinchazón con calor o fiebre,
     dolor en reposo o de noche): parar y buscar atención médica, el mismo día si
     puede ser una rotura.
   - **La zona está bien 2 sesiones seguidas:** se vuelve a progresar con la rampa
     corta de la sección 1 (−10 % y después el peso anterior).
3. **Un historial visible** para analizarlo a posteriori (hecho): Perfil → Molestias, y
   desde el aviso del fisioterapeuta en el entreno. Muestra:
   - **Ahora:** lo que las reglas están aplicando en cada zona (pausa, sin subir esta
     vez o vuelta al peso de antes) y el aviso del fisioterapeuta si lo hay.
   - **La figura** de delante y de detrás con las zonas apuntadas: más intensas las de
     las últimas 8 semanas (la ventana de las reglas), más tenues las anteriores. Al
     tocar una zona, en la figura o en la lista, se ven solo sus registros y un resumen
     (cuántas veces, entre qué fechas y la peor intensidad).
   - **Cada registro por sesión**, de lo más reciente a lo más antiguo: zona y punto, en
     qué ejercicio o pregunta, intensidad, si se fue al calentar, cómo estaba a la
     mañana siguiente y la nota.

   Falta la exportación, que queda para más adelante.

Para que la regla sepa qué ejercicios cargan una zona, cada ejercicio del catálogo
lleva las zonas que carga (por ejemplo: sentadilla, rodilla y cadera; peso muerto,
espalda baja, cadera y agarre). Si la zona apuntada es «otra», solo se guarda y se avisa.

## 7. Series por tiempo (modelo de datos)

Hoy `planned_set_schemes.target_reps` es un texto como «8-12» y `set_entries` solo
guarda peso, repeticiones y RPE. No hay duración por serie. Hace falta:

- **En el catálogo:** cada sostén lleva su protocolo (`hold`), en lugar de un campo
  `measure: 'reps' | 'time'`: series, contracciones, segundos, pausa, descanso y
  cómo elegir la carga. Un ejercicio sin `hold` se cuenta en repeticiones.
- **Una migración nueva (la 0009):**
  - `set_entries.hold_seconds`: los segundos de cada contracción. `reps` pasa a ser el
    número de contracciones: 1 en «4 × 20 s», y 4 en las contracciones de 3 s.
  - `planned_set_schemes.target_seconds` no hizo falta: los segundos salen del
    protocolo del catálogo. En la fase 6 tampoco hizo falta.
- **Una cuenta atrás de la serie en la sesión activa**, aprovechando los temporizadores
  que ya existen.
- **Una progresión con el tiempo fijo que sube el peso.** No hace falta un campo
  «¿subió el peso?»: la app compara con la última vez y muestra «+2,5 kg» o «+0 kg».
- **Intensidad sin dinamómetro:** el RPE solo tiende a quedarse corto en los
  sostenes pesados, así que se ancla en el tiempo:
  - 20 s: «una carga que podrías aguantar unos 40 s», con un RPE de 7 al final del
    primer sostén y de 8 en el último, sin temblar.
  - 3 s: casi máxima, RPE 9–10, sin perder el ángulo.

## 8. Ejercicios

| Ejercicio | Zona | Evidencia | Protocolo |
| --- | --- | --- | --- |
| Extensión de rodilla isométrica (máquina) | Tendón rotuliano y cuadricipital | Kubo et al. 2001, en personas sanas | 4 × 20 s |
| Elevación de talones isométrica (máquina o Smith) | Aquiles | Arampatzis et al.; Bohm 2014; Albracht y Arampatzis 2013 | 5 series de 4 contracciones de 3 s con 3 s de pausa, casi máximas |
| Colgarse de la barra | Agarre: flexores del antebrazo y poleas | Extrapolación | Por tiempo |
| Paseo del granjero | Agarre y tronco | Extrapolación | Por tiempo |
| Sostén arriba en el peso muerto | Agarre | Extrapolación | Por tiempo |

En el agarre se progresa primero en tiempo y luego en carga, y no se suma mucho trabajo
de golpe encima de mucho volumen de tracción, porque el punto débil es el codo.

Hecho en la fase 5: los cinco están en el catálogo. Los de agarre llevan 3 series de
20–40 s (10–20 s el sostén arriba en el peso muerto), una decisión de diseño, y la app
los marca como extrapolados. Desde la fase 6 entran en el plan (sección 9), y
también cambiando un ejercicio del mismo músculo, por ejemplo la extensión de
cuádriceps por la isométrica.
El ejercicio de aductores de Copenhague tiene evidencia (prevención de lesiones de
ingle), pero se cuenta en repeticiones y ningún hueco del plan lo usaría. En la fase 6
se aplazó otra vez: no se pudieron comprobar las series y repeticiones de Harøy 2019
en el texto completo.

**Candidatos para la fase 1** (se añaden solo si la evidencia lo respalda):
sentadilla española y sentadilla isométrica contra la pared (rotuliano; estudiadas sobre
todo en rehabilitación), curl nórdico (isquiotibiales), ejercicio de aductores de
Copenhague (ingle) e isométricos del manguito rotador (solo hay datos de
rehabilitación).

## 9. Plantilla de bloque

- 4 series de 20 s, o 4–5 contracciones muy pesadas de 3 s.
- 4 días por semana en todos los estudios; 2–3 días no se han probado. A ser posible,
  sin repetir el mismo tendón en días seguidos y nunca 3 días seguidos.
- **12 semanas o más**, así que abarca varios mesociclos seguidos (por ejemplo, tres
  bloques de 4 + 1 semanas). Es justo como se usa la app.
- En el generador: una opción por mesociclo para incluir los sostenes, colocados en los
  días que trabajan esa zona. La descarga reduce sus series a la mitad, como en el resto.
- **¿Antes o después del ejercicio?** **Después** del ejercicio principal de esa zona
  y antes de sus accesorios (al final de la sesión, el músculo cansado da menos
  estímulo). Un sostén pesado fatiga el mismo músculo y restaría
  rendimiento al ejercicio principal. Un isométrico suave antes de entrenar es otra
  cosa: es un calentamiento, o se usa para aliviar el dolor en la tendinopatía
  (Rio et al. 2015), y no es lo que buscamos. Los estudios hacían los sostenes solos,
  así que el orden se confirma en la fase 1.

Hecho en la fase 6, sin migración (los sostenes van en la selección de ejercicios del
bloque):

- Al crear un bloque, el interruptor «Sostenes para tendones» añade los de rodilla y
  gemelo. La lista de ejercicios ofrece los cinco, con un filtro «Sostenes».
- Van en los días de pierna, después de los ejercicios principales y antes de los
  accesorios, como mucho 4 días por semana. En cuerpo completo con 5 sesiones o más,
  en una sí y en otra no. La pantalla dice cuántos días salen y que en los estudios
  eran 4.
- Los de agarre también van en los días de pierna, después del peso muerto, uno por
  día y por turnos. Así no se suman al volumen de tracción, que ya carga el codo
  (sección 8).
- La descarga deja la mitad de las series, y el aumento de volumen no les suma
  ninguna.
- Las 12 semanas o más se consiguen dejando el interruptor encendido en los bloques
  siguientes; el texto de ayuda lo dice.

## Fuera de la app

- Calcular la capacidad del tendón.
- La vitamina C y el colágeno.
- Decir en qué fase del modelo de Cook y Purdam está alguien.

## Orden de implementación

Primero lo que protege lo que el usuario ya hace, y después los ejercicios nuevos.

| Fase | Qué | Migración |
| --- | --- | --- |
| 0 | ✅ Commitear el trabajo pendiente (ejercicios omitidos, anillo de sesión, temporizadores) | Ya existe la 0007 |
| 1 | ✅ Investigación: las reglas finales en `docs/tendon-load.md` | — |
| 2 | ✅ Vuelta tras un parón y ejercicios nuevos (secciones 1 y 2) | No |
| 3 | ✅ Recoger las molestias y las señales tempranas (secciones 4 y 5) | Sí |
| 4 | ✅ Zonas explícitas en el catálogo (`zones` en cada ejercicio, y `plane` horizontal o vertical en empujes y tracciones, que también corrige las variantes) y reglas sobre esas señales (sección 6) | No |
| 5 | ✅ Series por tiempo y ejercicios nuevos (secciones 7 y 8) | Sí, la 0009 |
| 6 | ✅ Plantilla de bloque en el generador (sección 9) y `docs/planning-consistency.md` | No |

Cada fase va en su propio commit o PR, con los textos en `en.ts` y `es.ts`, los tests
(`npm test` y `npm run test:ui`) y una prueba en el móvil.

## Fuentes (del chat original)

- Kubo et al. 2001, J Physiol: https://pmc.ncbi.nlm.nih.gov/articles/PMC2278867
- Bohm, Mersmann y Arampatzis 2015: https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4532714/
- Lazarczuk et al. 2022: https://pmc.ncbi.nlm.nih.gov/articles/PMC9474511
- Albracht y Arampatzis 2013: https://pubmed.ncbi.nlm.nih.gov/23328797/
- Rio et al. 2015: https://pubmed.ncbi.nlm.nih.gov/25979840/
- Mersmann et al. 2017: https://www.frontiersin.org/articles/10.3389/fphys.2017.00987/full
- Magnusson y Kjaer 2019: https://pmc.ncbi.nlm.nih.gov/articles/PMC6395417
- Magnusson, Langberg y Kjaer 2010: https://www.nature.com/nrrheum/journal/v6/n5/full/nrrheum.2010.43.html
- Dideriksen et al. 2017: https://research.birmingham.ac.uk/en/publications/tendon-collagen-synthesis-declines-with-immobilization-in-elderly/
- Cook y Purdam 2009: https://pubmed.ncbi.nlm.nih.gov/18812414/
- Cook et al. 2016: https://pubmed.ncbi.nlm.nih.gov/27127294/
