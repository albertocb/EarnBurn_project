# Cómo apuntar notas como issues de GitHub

Cada nota sobre la app (un fallo, una mejora o una idea) va en un issue de
GitHub, en https://github.com/albertocb/EarnBurn_project/issues

## Desde el móvil (lo más cómodo)

1. Instala la app **GitHub** desde Play Store e inicia sesión. También vale el navegador, en `github.com/albertocb/EarnBurn_project/issues/new`.
2. Entra en el repositorio **EarnBurn_project**, pestaña **Issues**, y pulsa **+** o **New issue**.
3. **Título:** una frase corta con lo que ves o quieres. Por ejemplo, "Opción de rangos de 15-20 reps para hipertrofia".
4. **Descripción:**
   - **Dónde:** la pantalla (Plan, Entreno, la semana, Perfil…).
   - **Qué pasa o qué te gustaría.** Si es un fallo, los pasos para que se repita.
   - **Por qué:** el motivo de entrenamiento o de uso. Ayuda mucho a decidir cómo hacerlo.
   - **Capturas:** se pueden adjuntar directamente desde el móvil.
5. **Etiqueta** (en *Labels*): `bug` si algo falla, `enhancement` si es una mejora o una idea nueva, `question` si es una duda.
6. **Una nota por issue.** Si una nota trae dos cosas distintas, mejor dos issues: así cada una se cierra cuando entra en una versión.

## Desde el ordenador

```bash
gh issue create --repo albertocb/EarnBurn_project
```

Pregunta el título y la descripción en la terminal.

## Qué pasa después

- Se revisan los issues abiertos y se resuelven en ramas.
- Cada pull request incluye `Closes #N`, así que al fusionarlo GitHub cierra el issue solo.
- En cada release, las notas de la versión listan lo que ha entrado (ver [RELEASING.md](RELEASING.md)).
