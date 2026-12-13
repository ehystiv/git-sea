#!/bin/sh
# Builds a repo in $1 with two commits:
#   base   lib.rs with three functions
#   move   moves `first` to the end of lib.rs, moves `second` into a new util.rs (indented in a
#          module), and edits one line of `middle`
set -eu
dir="$1"
mkdir -p "$dir"
cd "$dir"
git init -q -b main
git config user.name "Fixture"
git config user.email "fixture@example.com"
git config commit.gpgsign false

cat > lib.rs <<'RS'
fn first() {
    let total = compute_the_total(1);
    println!("first {total}");
}

fn middle() {
    let a = alpha();
    let b = beta();
    let c = gamma();
    println!("{a} {b} {c}");
}

fn second() {
    let value = read_the_value(2);
    println!("second {value}");
}
RS
git add . && git commit -q -m "base"

cat > lib.rs <<'RS'
fn middle() {
    let a = alpha();
    let b = beta_edited();
    let c = gamma();
    println!("{a} {b} {c}");
}

fn first() {
    let total = compute_the_total(1);
    println!("first {total}");
}
RS
cat > util.rs <<'RS'
mod util {
    fn second() {
        let value = read_the_value(2);
        println!("second {value}");
    }
}
RS
git add -A && git commit -q -m "move"
