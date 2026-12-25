#!/usr/bin/env bash
# Reparte las compilaciones y los emuladores de Android entre las apps que se desarrollan
# en un mismo ordenador. Espera su turno, ejecuta la orden y lo devuelve al terminar.
#
#   turno.sh                                  # qué hay en marcha y qué cabe
#   turno.sh --app APP compilar -- ORDEN...   # espera, compila y suelta el turno
#   turno.sh --app APP emulador -- ORDEN...   # espera, abre el emulador; suelta al cerrarlo
#
#   --app APP      quién lo pide: un nombre fijo por app, el mismo desde cualquier carpeta
#                  (también vale la variable TURNO_APP)
#   --espera MIN   minutos de espera como mucho (60)
#
# Regla: una compilación, dos emuladores, y un solo emulador mientras se compila.
# Hay dos huecos: un emulador ocupa uno; una compilación ocupa uno y además el candado de
# compilar. Son candados del sistema (flock), y se sueltan solos si el proceso muere.
# Además espera a que haya memoria disponible: 6 GB para compilar y 5 para un emulador.
# Nunca cierra ni para nada de otra app: solo espera.
#
# No pares este script con kill -9: soltaría el turno sin parar lo que lanzó. Con un kill
# normal o Ctrl+C sí lo para.
#
# Sale con el código de la orden, con 75 si no consiguió turno o con 2 si se usa mal.
#
# Este archivo es el mismo en todas las apps: si lo cambias, cámbialo en todas.
set -uo pipefail

DIR="${TURNO_DIR:-$HOME/.local/state/turno-android}"
BUILD="$DIR/compilacion" SLOT1="$DIR/hueco-1" SLOT2="$DIR/hueco-2" DECISION="$DIR/decision"
APP="${TURNO_APP:-}"
RECHECK="${TURNO_CADA:-15}"  # segundos entre miradas a lo que no avisa cuando cambia
WAIT_MIN=60
BUSY_PCT=15                  # por debajo, un daemon de Gradle está en reposo y no cuenta
NO_TURN=75
# Megas disponibles para poder empezar. Medido: un emulador ocupa 4,6 GB y una compilación, 5 a 6,7.
declare -A NEED_MB=([compilar]=6144 [emulador]=5120)

say() { echo "turno: $*" >&2; }
usage() { sed -n '2,/^set /{/^set /d;s/^# \{0,1\}//;p}' "$0" >&2; exit 2; }

# ── Candados y notas ────────────────────────────────────────────────────────

# Read from the kernel's list, because trying the lock would get in the way of who is waiting.
# Only the inode is compared: on btrfs, `stat` and the kernel give different device numbers.
held() {
    local inode
    inode="$(stat -c '%i' "$1" 2>/dev/null)" || return 1
    awk -v inode="$inode" \
        '$2 == "FLOCK" { split($6, id, ":"); if (id[3] == inode) found = 1 } END { exit !found }' /proc/locks
}

# Each slot has a note: "app|compilar or emulador|since|pid|state". The state is "en marcha"
# once the turn is granted. A note can outlive a crash, so it only counts while its lock is
# held and its process is alive.
read_note() {
    held "$1" || return 1
    IFS='|' read -r n_app n_what n_since n_pid n_state <"$1" || return 1
    [[ "$n_pid" =~ ^[0-9]+$ ]] && kill -0 "$n_pid" 2>/dev/null
}
write_note() { echo "$APP|$action|$(date +%H:%M)|$$|$1" >"$slot_file"; }

holders() {
    local file n_app n_what n_since n_pid n_state
    for file in "$SLOT1" "$SLOT2"; do
        read_note "$file" || continue
        echo "  - $n_app: $n_what, desde las $n_since$([[ "$n_state" == "en marcha" ]] || echo ' (esperando a que quepa)')"
    done
}

# ── Qué hay en marcha, se haya pedido turno o no ────────────────────────────

# Field N of /proc/PID/stat, counted after the name, which may hold spaces.
stat_field() {
    local stat
    stat="$(cat "/proc/$1/stat" 2>/dev/null)" || { echo 0; return; }
    awk -v n="$2" '{ print $n }' <<<"${stat##*) }"
}
ticks() { echo $(($(stat_field "$1" 12) + $(stat_field "$1" 13))); }
project() {
    local dir
    dir="$(readlink "/proc/$1/cwd" 2>/dev/null)" || { echo '¿?'; return; }
    basename "${dir%/android}"
}

# The turn an emulator was opened with, by the pid that holds it; 0 if none. It is known by a
# variable it inherits, which holds even if it leaves its parent, or else by its ancestors.
turn_of() {
    local pid="$1" turn
    turn="$(tr '\0' '\n' 2>/dev/null <"/proc/$pid/environ" | sed -n 's/^TURNO_EMULADOR=//p')"
    if [[ -n "$turn" ]]; then echo "$turn"; return; fi
    while ((pid > 1)) && [[ -z "${granted[$pid]:-}" ]]; do pid="$(stat_field "$pid" 2)"; done
    echo $((pid > 1 ? pid : 0))
}

available_mb() { awk '/^MemAvailable:/ { print int($2 / 1024) }' /proc/meminfo; }
gb() { echo "$(($1 / 1024)),$(($1 % 1024 * 10 / 1024)) GB"; }
memory_for() { (($(available_mb) >= NEED_MB[$1])); }
memory() {
    echo "hay $(gb "$(available_mb)") de memoria disponible y para ${1/#emulador/un emulador} hacen falta $(gb "${NEED_MB[$1]}")"
}

short_since=""
# Fills:
#   builds, emulators    what can be seen running, to show it
#   build_on             another app is building, whether it can be seen yet or not
#   emulators_on         emulators open, counting the turns granted but not started yet
#   own_emulator         one of them is an emulator of this app, opened with a turn
#   short_since          since when there is no memory to build, with no build to blame for it
# Only the program itself counts, not a shell or an agent with these words in its command line.
scan() {
    local pid comm args port pct hz turn file n_app n_what n_since n_pid n_state
    local -A daemons=() granted=()
    builds=() emulators=() build_on=false emulators_on=0 own_emulator=false
    for file in "$SLOT1" "$SLOT2"; do
        read_note "$file" && [[ "$n_state" == "en marcha" && "$n_pid" != "$$" ]] || continue
        if [[ "$n_what" == compilar ]]; then build_on=true; continue; fi
        granted[$n_pid]=1
        emulators_on=$((emulators_on + 1))
        [[ "$n_app" == "$APP" ]] && own_emulator=true
    done
    while read -r pid comm args; do
        case "$comm" in
            qemu-system*)
                # Other virtual machines run on the same program. The emulator keeps the words it
                # was opened with: `-avd NAME`, or `@NAME` when Expo opens it.
                [[ " $args " =~ \ (-avd\ +|@)([A-Za-z0-9._-]+)\  ]] || continue
                port="$(sed -n 's/.*-port \([0-9]*\).*/\1/p' <<<"$args")"
                emulators+=("${BASH_REMATCH[2]}, puerto ${port:-sin indicar} (pid $pid)")
                # The first one of each turn is already counted.
                turn="$(turn_of "$pid")"
                if [[ "${granted[$turn]:-}" == 1 ]]; then
                    granted[$turn]=0
                else
                    emulators_on=$((emulators_on + 1))
                fi
                ;;
            java)
                case "$args" in
                    # From Gradle 8.14 on, gradlew runs the jar and the class name is not there.
                    *GradleWrapperMain* | *gradle-wrapper.jar*) builds+=("$(project "$pid"): gradlew (pid $pid)") ;;
                    *GradleDaemon* | *GradleWorkerMain* | *KotlinCompileDaemon*) daemons[$pid]="$(ticks "$pid")" ;;
                esac
                ;;
            ninja | clang | clang++ | cmake) builds+=("$(project "$pid"): $comm (pid $pid)") ;;
        esac
    done < <(ps -eo pid=,comm=,args=)
    if ((${#daemons[@]})); then
        sleep 2
        hz="$(getconf CLK_TCK)"
        for pid in "${!daemons[@]}"; do
            pct=$((($(ticks "$pid") - daemons[$pid]) * 100 / (2 * hz)))
            ((pct >= BUSY_PCT)) && builds+=("$(project "$pid"): Gradle o Kotlin al $pct % de CPU (pid $pid)")
        done
    fi
    ((${#builds[@]})) && build_on=true
    if [[ "$action" == compilar && "$build_on" == false ]] && ! memory_for compilar; then
        short_since="${short_since:-$SECONDS}"
    else
        short_since=""
    fi
}

# Would one more of these fit next to what `scan` found?
fits() {
    case "$1" in
        compilar) [[ "$build_on" == false ]] && ((emulators_on <= 1)) ;;
        emulador) ((emulators_on == 0)) || { ((emulators_on == 1)) && [[ "$build_on" == false ]]; } ;;
    esac
}

running() {
    local list=()
    ((${#builds[@]})) && list+=("${builds[@]}")
    ((${#emulators[@]})) && list+=("${emulators[@]}")
    ((${#list[@]})) && printf '  - %s\n' "${list[@]}"
    return 0
}

# ── Esperar ─────────────────────────────────────────────────────────────────

waiting=()  # processes of ours to stop if we are told to leave
leave() {
    ((${#waiting[@]})) && kill "${waiting[@]}" 2>/dev/null
    exit "$1"
}
give_up() {
    say "no hubo turno en $WAIT_MIN minutos. Ahora mismo lo tienen:"
    holders >&2
    scan; running >&2
    memory_for "$action" || say "$(memory "$action")."
    say "si uno de los emuladores es tuyo, ciérralo tú y vuelve a pedir turno. Lo de otra app no se toca."
    leave "$NO_TURN"
}
left() { echo $((deadline > SECONDS ? deadline - SECONDS : 0)); }

# Two apps that wait to build, each with its own emulator open, would wait forever. So would one
# whose own emulator takes the memory it is waiting for. Goes by what the last `scan` found.
refuse_if_own_emulator() {
    [[ "$action" == compilar && "$own_emulator" == true ]] || return 0
    if ((emulators_on >= 2)); then
        say "hay dos emuladores abiertos y uno es de $APP. Con dos no se compila."
    elif [[ -n "$short_since" ]] && ((SECONDS - short_since >= RECHECK)); then
        say "$(memory compilar), con un emulador de $APP abierto."
    else
        return 0
    fi
    holders >&2
    running >&2
    say "cierra el tuyo, si no lo usa otra sesión, y vuelve a pedir turno."
    leave "$NO_TURN"
}

# Waits for the first of these flock processes and leaves its pid in `winner`. A flock taken by
# a child on our descriptor stays ours when the child ends, and waiting in the background lets
# a signal through. Now and then it looks whether it still makes sense to wait.
await() {
    local tick code
    while :; do
        sleep "$RECHECK" 6>&- 7>&- 8>&- 9>&- & tick=$!
        waiting=("$@" "$tick")
        wait -n -p winner "$@" "$tick"; code=$?
        if [[ "$winner" != "$tick" ]]; then
            kill "$tick" 2>/dev/null; wait "$tick" 2>/dev/null
            waiting=()
            return "$code"
        fi
        [[ "$action" == compilar ]] && { scan; refuse_if_own_emulator; }
    done
}

wait_build() {
    flock -n 7 && return
    scan; refuse_if_own_emulator
    say "hay otra compilación en turno ($(cut -d'|' -f1 "$BUILD")). Espero."
    flock -w "$(left)" 7 6>&- 8>&- 9>&- &
    await $! || give_up
}

wait_slot() {
    local one two
    for slot in 8 9; do flock -n "$slot" && return; done
    scan; refuse_if_own_emulator
    say "los dos huecos están ocupados. Espero a que se libere uno:"
    holders >&2
    # Without the build lock (7): if we are killed, an orphan must not keep it.
    flock -w "$(left)" 8 6>&- 7>&- 9>&- & one=$!
    flock -w "$(left)" 9 6>&- 7>&- 8>&- & two=$!
    await "$one" "$two" || { kill "$one" "$two" 2>/dev/null; give_up; }
    [[ "$winner" == "$one" ]] && slot=8 || slot=9
    # The other one may have been taken too: give it back.
    kill "$one" "$two" 2>/dev/null
    wait "$one" "$two" 2>/dev/null
    flock -u $((17 - slot))
}

# Having a slot is enough among those who ask for a turn. Emulators and builds started without
# one hold no lock, so they are looked up. Looking and granting go together, one app at a time:
# otherwise two could see the same room and both take it.
take_turn() {
    local why told=""
    while :; do
        flock -w "$(left)" 6 7>&- 8>&- 9>&- &
        await $! || give_up
        scan
        why=""
        if ! fits "$action"; then why=cabe; elif ! memory_for "$action"; then why=memoria; fi
        if [[ -z "$why" ]]; then
            write_note "en marcha"
            flock -u 6
            return
        fi
        flock -u 6
        refuse_if_own_emulator
        if [[ "$told" != "$why" ]]; then
            case "$why" in
                cabe) say "tengo hueco, pero hay algo abierto con lo que no cabe. Miro cada $RECHECK segundos:" ;;
                memoria) say "tengo hueco, pero $(memory "$action"). Miro cada $RECHECK segundos. En marcha:" ;;
            esac
            running >&2
            told="$why"
        fi
        (($(left) > RECHECK)) || give_up
        sleep "$RECHECK" 6>&- 7>&- 8>&- 9>&- & waiting=($!)
        wait "${waiting[0]}"
        waiting=()
    done
}

# shellcheck disable=SC2329  # used by the trap at the end
descendants() {
    local child
    for child in $(pgrep -P "$1"); do descendants "$child"; echo "$child"; done
}

# ── Órdenes ─────────────────────────────────────────────────────────────────

status() {
    local what list
    scan
    echo "En marcha:"
    list="$(running)"; echo "${list:-  nada}"
    echo "Con turno:"
    list="$(holders)"; echo "${list:-  nadie}"
    echo "Memoria disponible: $(gb "$(available_mb)"). Disco libre: $(df -h --output=avail "$HOME" | tail -1 | tr -d ' ')"
    for what in compilar emulador; do
        if ! fits "$what" || { held "$SLOT1" && held "$SLOT2"; } || { [[ "$what" == compilar ]] && held "$BUILD"; }; then
            echo "$what: ahora no cabe, habría que esperar"
        elif ! memory_for "$what"; then
            echo "$what: habría que esperar, $(memory "$what")"
        else
            echo "$what: cabe"
        fi
    done
}

action=""
while (($#)); do
    case "$1" in
        --app) APP="${2:-}"; shift 2 || usage ;;
        --espera) WAIT_MIN="${2:-}"; shift 2 || usage ;;
        compilar | emulador) [[ -z "$action" ]] || usage; action="$1"; shift ;;
        --) shift; break ;;
        *) usage ;;
    esac
done
[[ "$WAIT_MIN" =~ ^[0-9]{1,4}$ ]] || usage
WAIT_MIN=$((10#$WAIT_MIN))  # 08 is eight, not a broken octal
if [[ -z "$action" ]]; then (($#)) && usage; status; exit 0; fi
(($#)) || usage
[[ "$APP" =~ ^[A-Za-z0-9_-]+$ ]] || { say "di qué app lo pide: --app NOMBRE (letras, números, - y _)."; exit 2; }

# A build script that asks for a turn inside another turn to build would wait for itself.
if [[ "$action" == compilar && -n "${TURNO_COMPILA:-}" ]] && kill -0 "$TURNO_COMPILA" 2>/dev/null; then exec "$@"; fi

mkdir -p "$DIR" 2>/dev/null
for file in "$DECISION" "$BUILD" "$SLOT1" "$SLOT2"; do
    # In a subshell: a failed `exec` redirection must not go on without the lock.
    (: >>"$file") 2>/dev/null || { say "no puedo escribir en $file: sin candados no hay turno."; exit 2; }
done
exec 6>>"$DECISION" 7>>"$BUILD" 8>>"$SLOT1" 9>>"$SLOT2"
deadline=$((SECONDS + WAIT_MIN * 60 + 1))
trap 'leave 143' TERM HUP
trap 'leave 130' INT

if [[ "$action" == compilar ]]; then
    wait_build
    echo "$APP" >"$BUILD"
fi
slot=""
wait_slot
[[ "$slot" == 8 ]] && slot_file="$SLOT1" || slot_file="$SLOT2"
write_note "espera"
trap ': >"$slot_file"' EXIT  # before the lock goes, so nobody reads an old note
take_turn

say "turno para $action ($APP)."

# The command must not inherit the locks: a Gradle daemon would keep them after the build.
if [[ "$action" == compilar ]]; then export TURNO_COMPILA=$$; else export TURNO_EMULADOR=$$; fi
"$@" 6>&- 7>&- 8>&- 9>&- <&0 &
child=$!
# Told to stop, it stops what it started, and only that, before giving the turn back.
# shellcheck disable=SC2046  # one pid per word
trap 'kill $(descendants "$child") "$child" 2>/dev/null' TERM HUP INT
wait "$child"; code=$?
while kill -0 "$child" 2>/dev/null; do wait "$child"; code=$?; done
exit "$code"
