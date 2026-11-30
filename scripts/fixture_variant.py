"""Change only the deterministic local fixture, without exposing its secret."""
import argparse
import subprocess

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('variant', type=int, choices=(1, 2))
args = parser.parse_args()
code = '''
const response=await fetch('http://127.0.0.1:8080/__admin/variant', {
method:'POST',headers:{'Content-Type':'application/json','X-Fixture-Token':process.env.FIXTURE_ADMIN_TOKEN},
body:JSON.stringify({variant:VARIANT})});
if(!response.ok) process.exit(1);
console.log('Fixture revision VARIANT selected');
'''.replace('VARIANT', str(args.variant))
subprocess.run(['docker', 'compose', 'exec', '-T', 'fixture', 'node', '--input-type=module', '-e', code], check=True)
