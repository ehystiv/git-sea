# Builds a demo repository for the screenshots: feature branches, merges and tags, fictional authors.
import subprocess, os, random, sys
random.seed(7)
d=sys.argv[1]
os.makedirs(d,exist_ok=True)
def g(*a,env=None):
    subprocess.run(['git','-C',d,*a],check=True,capture_output=True,env=env)
g('init','-q','-b','main')
authors=[("Ada Lovelace","ada@example.com"),("Grace Hopper","grace@example.com"),("Alan Turing","alan@example.com"),("Margaret Hamilton","margaret@example.com"),("Linus Pauling","linus@example.com")]
t=[1773532800]
n=[0]
def commit(msg,author=None):
    a=author or random.choice(authors)
    t[0]+=random.randint(20000,330000); n[0]+=1
    f=os.path.join(d,f"src/{random.choice(['app','graph','ui','api','store','net'])}/f{n[0]}.ts")
    os.makedirs(os.path.dirname(f),exist_ok=True)
    open(f,'a').write(f"// {n[0]} {msg}\n")
    g('add','-A')
    env=dict(os.environ,GIT_AUTHOR_NAME=a[0],GIT_AUTHOR_EMAIL=a[1],GIT_COMMITTER_NAME=a[0],GIT_COMMITTER_EMAIL=a[1],GIT_AUTHOR_DATE=f"{t[0]} +0100",GIT_COMMITTER_DATE=f"{t[0]} +0100")
    g('commit','-q','-m',msg,env=env)
def merge(br,msg):
    t[0]+=5000
    a=authors[0]
    env=dict(os.environ,GIT_AUTHOR_NAME=a[0],GIT_AUTHOR_EMAIL=a[1],GIT_COMMITTER_NAME=a[0],GIT_COMMITTER_EMAIL=a[1],GIT_AUTHOR_DATE=f"{t[0]} +0100",GIT_COMMITTER_DATE=f"{t[0]} +0100")
    g('merge','-q','--no-ff','-m',msg,br,env=env)
feats=[("search","feat(search): filter commits by author"),("search","feat(search): match paths across renames"),
("timeline","feat(timeline): place commits on real dates"),("timeline","perf(timeline): draw only the visible days"),
("auth","feat(auth): sign in with a token"),("auth","fix(auth): refresh the token before it expires"),
("export","feat(export): save the graph as an image"),("dark","feat(ui): dark theme"),("dark","fix(ui): contrast of the badges"),
("stats","feat(stats): commits per author"),("stats","feat(stats): heatmap of the changes"),("cache","perf(cache): keep the layout on disk"),
("minimap","feat(minimap): show the whole history"),("palette","feat(palette): run every command from the keyboard"),
("i18n","feat(i18n): Italian translation"),("diff","feat(diff): split view"),("diff","fix(diff): highlight changed words")]
mainmsgs=["fix: typo in the README","chore: update dependencies","docs: explain the shortcuts","fix(graph): lanes after an octopus merge","refactor: split the store","test: cover the lane layout","ci: run on Windows too","fix: crash on an empty repository"]
commit("chore: initial commit")
for i in range(4): commit(random.choice(mainmsgs))
open_branches=[]
version=[0,1,0]
for step in range(60):
    r=random.random()
    if r<0.3 and len(open_branches)<5:
        name,msg=feats[len([1 for _ in open_branches])%len(feats)] if False else random.choice(feats)
        br=f"feat/{name}-{step}"
        g('checkout','-q','-b',br,'main')
        scope=msg.split('(')[1].split(')')[0] if '(' in msg else name
        extra=[f"test({scope}): cover the new cases",f"fix({scope}): empty state",f"refactor({scope}): smaller functions",f"docs({scope}): describe the option",f"perf({scope}): cache the result",f"fix({scope}): keyboard focus"]
        random.shuffle(extra)
        commit(msg)
        for k in range(random.randint(0,3)): commit(extra[k])
        open_branches.append(br); g('checkout','-q','main')
    elif r<0.55 and open_branches:
        br=random.choice(open_branches)
        g('checkout','-q',br); commit(random.choice(["fix: address the review","test: one more edge case","refactor: clearer names","style: format"])); g('checkout','-q','main')
    elif r<0.8 and open_branches:
        br=open_branches.pop(0)
        merge(br,f"Merge pull request #{100+step} from {br}")
        if random.random()<0.35:
            version[1]+=1; version[2]=0
            g('tag',f"v{version[0]}.{version[1]}.{version[2]}")
    else:
        commit(random.choice(mainmsgs))
for br in open_branches[:3]:
    pass
g('checkout','-q','main')
