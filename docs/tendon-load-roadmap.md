# Carga de tendones y articulaciones: plan de funciones

Resumen de lo decidido el 2026-12-12, a partir del chat «Entrenamiento de tendones».
Los números marcados como **provisionales** se confirman en la fase 1 (investigación)
antes de programarlos.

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

| Días sin hacer el ejercicio | 1.ª sesión | 2.ª sesión | 3.ª sesión |
| --- | --- | --- | --- |
| Menos de 14 | Normal | — | — |
| 14–27 | −10 % | Peso anterior | — |
| 28–55 | −20 % | −10 % | Peso anterior |
| 56 o más | −30 % y RIR +2 | −15 % | Peso anterior |

Números **provisionales**. Lo que los respalda:

- Dideriksen et al. 2017: tras 2 semanas inmovilizados, la rigidez del tendón casi no
  cambió. Por eso no se toca nada por debajo de 14 días.
- La fuerza máxima se mantiene unas 3 semanas sin entrenar en personas entrenadas
  (a confirmar).
- Los estudios de descarga total (reposo en cama, pierna suspendida) muestran pérdidas
  de rigidez en semanas. Un parón de gimnasio no es descarga total (sigues andando),
  así que esos datos son el peor caso.

En ejercicios con el peso corporal no se puede quitar peso: se pide más margen (RIR +2)
o menos repeticiones. En una máquina asistida se añade asistencia.

**Sin migración:** `LastPerformance` ya guarda la fecha de la última sesión.

## 2. Ejercicios nuevos o cambiados

Un ejercicio o una variante nuevos (otro agarre, otro ángulo, más profundidad) cargan
el tendón de una forma a la que no está acostumbrado.

**Regla (provisional):** cuenta como nuevo si nunca se hizo o si no se hizo en las
últimas 8 semanas. Esto incluye el que entra con un cambio (*swap*).

- 1.ª sesión: RIR +2 sobre lo planificado.
- 2.ª sesión: RIR +1.
- 3.ª sesión: lo planificado.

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
    con la zona elegida resaltada. La lista de zonas sale de la fase 1.
  - **La intensidad:** leve, moderada o fuerte.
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
  concreto, no como agujetas?». Si la respuesta es sí, se elige la zona.
- **Durante la sesión:** la molestia por ejercicio de la sección 4, con «¿Se fue al
  calentar?».
- **En la sesión siguiente:** si la última vez se apuntó una molestia, «¿Cómo quedó la
  molestia de la rodilla después? Mejor, igual o peor al enfriar o al día siguiente».
  Así se completa la señal 3, que ocurre en momentos distintos.

## 6. ¿Solo guardar los datos o un algoritmo?

**Las dos cosas, por capas:**

1. **Guardar los datos estructurados desde el primer día.** Sin eso no hay ni análisis
   ni reglas.
2. **Reglas simples y explicadas, no un modelo opaco.** La base candidata es el
   *pain-monitoring model* (Silbernagel et al. 2007, a verificar en la fase 1). Se
   puede seguir entrenando si el dolor durante el ejercicio es moderado como mucho,
   desaparece a la mañana siguiente y no aumenta de una semana a otra. Las reglas
   (umbrales **provisionales**):
   - **Una señal aislada:** se guarda y se muestra un aviso suave.
   - **Se repite en la misma zona en 2 sesiones seguidas, vuelve peor al día siguiente
     o la rigidez de la mañana va a más:** se congela la progresión (no subir peso) en
     los ejercicios que cargan esa zona, se sugiere bajar la carga (por ejemplo, −20 %
     o una serie menos) y se explica por qué.
   - **Dura 2–3 semanas o empeora:** se recomienda ver a un fisioterapeuta.
   - **Desaparece durante 2 sesiones:** se vuelve a progresar con la rampa de la
     sección 1.
3. **Un historial visible** (y una exportación más adelante) para analizarlo a
   posteriori.

Para que la regla sepa qué ejercicios cargan una zona, cada ejercicio del catálogo
lleva las zonas que carga (por ejemplo: sentadilla, rodilla y cadera; peso muerto,
espalda baja, cadera y agarre). Si la zona apuntada es «otra», solo se guarda y se avisa.

## 7. Series por tiempo (modelo de datos)

Hoy `planned_set_schemes.target_reps` es un texto como «8-12» y `set_entries` solo
guarda peso, repeticiones y RPE. No hay duración por serie. Hace falta:

- **En el catálogo:** `measure: 'reps' | 'time'` en cada ejercicio.
- **Una migración nueva:**
  - `planned_set_schemes.target_seconds`
  - `set_entries.hold_seconds`: los segundos de cada contracción. `reps` pasa a ser el
    número de contracciones: 1 en «4 × 20 s», y 4–5 en las contracciones de 3 s.
- **Una cuenta atrás de la serie en la sesión activa**, aprovechando los temporizadores
  que ya existen.
- **Una progresión con el tiempo fijo que sube el peso.** No hace falta un campo
  «¿subió el peso?»: la app compara con la última vez y muestra «+2,5 kg» o «+0 kg».
- **Intensidad sin dinamómetro, por RPE:**
  - 20 s: «una carga con la que 20 s cuestan mucho (RPE ~8) sin perder el ángulo».
  - 3 s: «casi máxima (RPE ~9)».

## 8. Ejercicios

| Ejercicio | Zona | Evidencia | Protocolo |
| --- | --- | --- | --- |
| Extensión de rodilla isométrica (máquina) | Tendón rotuliano y cuadricipital | Kubo et al. 2001, en personas sanas | 4 × 20 s |
| Elevación de talones isométrica (máquina o Smith) | Aquiles | Arampatzis et al.; Albracht y Arampatzis 2013 | 4–5 contracciones de 3 s con 3 s de pausa, casi máximas |
| Colgarse de la barra | Agarre: flexores del antebrazo y poleas | Extrapolación | Por tiempo |
| Paseo del granjero | Agarre y tronco | Extrapolación | Por tiempo |
| Sostén arriba en el peso muerto | Agarre | Extrapolación | Por tiempo |

En el agarre se progresa primero en tiempo y luego en carga, y no se suma mucho trabajo
de golpe encima de mucho volumen de tracción, porque el punto débil es el codo.

**Candidatos para la fase 1** (se añaden solo si la evidencia lo respalda):
sentadilla española y sentadilla isométrica contra la pared (rotuliano; estudiadas sobre
todo en rehabilitación), curl nórdico (isquiotibiales), ejercicio de aductores de
Copenhague (ingle) e isométricos del manguito rotador (solo hay datos de
rehabilitación).

## 9. Plantilla de bloque

- 4 series de 20 s, o 4–5 contracciones muy pesadas de 3 s.
- 2–4 días por semana, a ser posible sin repetir el mismo tendón en días seguidos.
- **12 semanas o más**, así que abarca varios mesociclos seguidos (por ejemplo, tres
  bloques de 4 + 1 semanas). Es justo como se usa la app.
- En el generador: una opción por mesociclo para incluir los sostenes, colocados en los
  días que trabajan esa zona. La descarga reduce sus series a la mitad, como en el resto.
- **¿Antes o después del ejercicio?** **Después** del ejercicio principal de esa zona,
  o al final de la sesión. Un sostén pesado fatiga el mismo músculo y restaría
  rendimiento al ejercicio principal. Un isométrico suave antes de entrenar es otra
  cosa: es un calentamiento, o se usa para aliviar el dolor en la tendinopatía
  (Rio et al. 2015), y no es lo que buscamos. Los estudios hacían los sostenes solos,
  así que el orden se confirma en la fase 1.

## Fuera de la app

- Calcular la capacidad del tendón.
- La vitamina C y el colágeno.
- Decir en qué fase del modelo de Cook y Purdam está alguien.

## Orden de implementación

Primero lo que protege lo que el usuario ya hace, y después los ejercicios nuevos.

| Fase | Qué | Migración |
| --- | --- | --- |
| 0 | Commitear el trabajo pendiente (ejercicios omitidos, anillo de sesión, temporizadores) | Ya existe la 0007 |
| 1 | Investigación: confirmar números, ejercicios y orden; las reglas finales en `docs/tendon-load.md` | — |
| 2 | Vuelta tras un parón y ejercicios nuevos (secciones 1 y 2) | No |
| 3 | Recoger las molestias y las señales tempranas (secciones 4 y 5) | Sí |
| 4 | Reglas sobre esas señales (sección 6) | No |
| 5 | Series por tiempo y ejercicios nuevos (secciones 7 y 8) | Sí |
| 6 | Plantilla de bloque en el generador (sección 9) y `docs/planning-consistency.md` | Quizá |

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
