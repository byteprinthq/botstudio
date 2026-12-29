// The browser side that can be tried without a panel: node --test tests/page.test.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { codeOf, compose, fillIn } from '../src/message.ts';
import { needsOf } from '../src/needs.ts';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const modules = JSON.parse(read('resources/bot/modules.json'));

test('the browser counts the rights as the panel does', () => {
    for (const { modules: given, ...want } of JSON.parse(read('tests/needs.json'))) {
        const got = needsOf(modules, given);
        assert.deepEqual([...got.rights].sort(), [...want.rights].sort());
        assert.deepEqual(got.intents, want.intents);
        assert.equal(got.number, want.number);
    }
});

test('every field, choice, right and intent has its words', () => {
    const words = new Set();
    const stack = [];
    for (const line of read('resources/lang/en/ui.php').split('\n')) {
        const open = /^\s*'([^']+)' => \[$/.exec(line);
        const word = /^\s*'([^']+)' => '/.exec(line);
        if (open) stack.push(open[1]);
        else if (word) words.add([...stack, word[1]].join('.'));
        else if (/^\s*\],/.test(line)) stack.pop();
    }
    const need = new Set(['setup.step_portal', 'state.unknown']);
    const fields = (all, name) => {
        for (const [key, field] of Object.entries(all)) {
            const id = `${name}_${key}`;
            need.add(`field.${id}`);
            for (const one of field.choices ?? []) need.add(`choice.${id}_${one}`);
            if (field.kind === 'list') {
                need.add(`add.${id}`);
                fields(field.fields, id);
            }
            for (const right of field.needs?.rights ?? []) need.add(`right.${right}`);
            for (const intent of field.needs?.intents ?? []) need.add(`intent.${intent}`);
        }
    };
    for (const [id, about] of Object.entries(modules)) {
        need.add(`module.${id}`).add(`about.${id}`);
        for (const right of about.rights) need.add(`right.${right}`);
        for (const intent of about.intents ?? []) need.add(`intent.${intent}`);
        fields(about.fields, id);
    }
    assert.deepEqual([...need].filter((one) => !words.has(one)), []);
});

test('no style we do not use', () => {
    const css = read('src/styles.css');
    assert.doesNotMatch(css, /gradient|text-transform:\s*uppercase/);
    for (const file of readdirSync(new URL('../src/', import.meta.url))) assert.doesNotMatch(read(`src/${file}`), /—|→|dangerouslySetInnerHTML/, file);
});

test('no answer or log of the panel holds a token', () => {
    for (const file of readdirSync(new URL('../php/', import.meta.url))) {
        // Named.php only turns the log of the panel off and on again around one line; it writes nothing itself.
        const code = read(`php/${file}`).replace(/Log::[gs]etDefaultDriver\(/g, '');
        assert.doesNotMatch(code, /UpdatesServerVariable|Log::|logger\(/, file);
        for (const [entry] of code.matchAll(/Activity::event[^;]*;/g)) assert.doesNotMatch(entry, /token\s*\)|\$token/, file);
    }
});

test('the code of a message is a file that gives the same message', async () => {
    const message = { id: 'm', name: 'It\'s "our" menu', content: 'a\n`b` ${c} \\ \u2028 "q" \'s\'', embeds: [{ title: 'T', text: '', colour: '#112233', fields: [{ name: 'type: "x"', value: '{user}' }] }], buttons: [{ id: 'b', label: 'Go', do: 'link', url: 'https://a.example/?q="1"' }] };
    const code = codeOf(message, message.name);
    const made = await import(`data:text/javascript,${encodeURIComponent(code)}`);
    const sent = [];
    made.default.start({ command: (name, run) => sent.push(name, run({ reply: (body) => body })) });
    assert.equal(sent[0], 'it-s-our-menu');
    assert.deepEqual(sent[1], compose(message));
    assert.equal(made.default.commands()[0].name, sent[0]);
});

test('values are filled in everywhere but in addresses and ids', () => {
    const message = { id: 'm', content: '{user}', embeds: [{ title: '{user}', url: 'https://a.example/{user}', fields: [{ name: '{user}', value: '{user}' }] }], buttons: [{ id: '{user}', label: '{user}', do: 'message' }], menu: [{ id: 'x', label: '{user}', do: 'message' }] };
    const body = fillIn(compose(message), (text) => text.replaceAll('{user}', 'Lina'));
    assert.equal(body.embeds[0].url, 'https://a.example/{user}');
    assert.deepEqual(body.embeds[0].fields, [{ name: 'Lina', value: 'Lina', inline: false }]);
    assert.equal(body.components[0].components[0].custom_id, 'own:m:{user}');
    assert.deepEqual(body.components[1].components[0].options, [{ label: 'Lina', value: 'x' }]);
});
