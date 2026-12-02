// This file is part of Moodle - http://moodle.org/
// SPDX-License-Identifier: GPL-3.0-or-later

import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {test} from 'node:test';

// Mock the inherited Moodle method: delegated items are provided by the fixtures.
// This tests Flexsections' ordering and delegation using the shipped AMD module.
class CoreExporter {
    cmItemsArray(state, cm) {
        return cm.delegatedItems ?? [{type: 'cm', id: cm.id, url: cm.url}];
    }
}

let Exporter;
const modulePath = process.env.FLEXSECTIONS_AMD_FILE ??
    new URL('../../amd/build/local/courseeditor/exporter.min.js', import.meta.url);
vm.runInNewContext(fs.readFileSync(modulePath, 'utf8'), {
    define(name, dependencies, factory) {
        assert.equal(name, 'format_flexsections/local/courseeditor/exporter');
        const exports = {};
        Exporter = factory(...dependencies.map(dependency => {
            if (dependency === 'exports') {
                return exports;
            }
            assert.equal(dependency, 'core_courseformat/local/courseeditor/exporter');
            return CoreExporter;
        }));
    },
});

const section = (id, cmlist = [], children = [], component = null) =>
    ({id, cmlist, children, component, sectionurl: '/section/' + id});
const cm = (id, delegatedItems) => ({id, url: '/activity/' + id, delegatedItems});
const item = (type, id) => ({type, id, url: '/' + type + '/' + id});
const state = (sections, cms, sectionlist) => ({
    course: {sectionlist},
    section: new Map(sections.map(value => [value.id, value])),
    cm: new Map(cms.map(value => [value.id, value])),
});

const fixtures = [
    {
        name: 'ordinary activities keep their order',
        state: state([section(1, [10, 11])], [cm(10), cm(11)], [1]),
        expected: ['section:1', 'cm:10', 'cm:11'],
    },
    {
        name: 'native subsection items appear at their owning module position once',
        state: state([section(1, [10, 20, 30]), section(2, [21, 22], [], 'mod_subsection')],
            [cm(10), cm(20, [item('section', 2), item('cm', 21), item('cm', 22)]), cm(21), cm(22), cm(30)], [1, 2]),
        expected: ['section:1', 'cm:10', 'section:2', 'cm:21', 'cm:22', 'cm:30'],
    },
    {
        name: 'Flexsections nested sections keep their depth-first order',
        state: state([section(1, [10], [section(2, [20], [section(3, [30])])])],
            [cm(10), cm(20), cm(30)], [1]),
        expected: ['section:1', 'cm:10', 'section:2', 'cm:20', 'section:3', 'cm:30'],
    },
    {
        name: 'native subsections also expand inside Flexsections children',
        state: state([section(1, [], [section(2, [20])]), section(3, [31], [], 'mod_subsection')],
            [cm(20, [item('section', 3), item('cm', 31)]), cm(31)], [1, 3]),
        expected: ['section:1', 'section:2', 'section:3', 'cm:31'],
    },
    {
        name: 'delegated hierarchy children are not emitted a second time',
        state: state([section(1, [20], [section(2, [21], [], 'mod_subsection')])],
            [cm(20, [item('section', 2), item('cm', 21)]), cm(21)], [1]),
        expected: ['section:1', 'section:2', 'cm:21'],
    },
    {
        name: 'empty native subsections keep their header',
        state: state([section(1, [20]), section(2, [], [], 'mod_subsection')],
            [cm(20, [item('section', 2)])], [1, 2]),
        expected: ['section:1', 'section:2'],
    },
    {
        name: 'an empty result from Moodle is preserved',
        state: state([section(1, [20])], [cm(20, [])], [1]),
        expected: ['section:1'],
    },
    {name: 'empty courses have no items', state: state([], [], []), expected: []},
];

for (const fixture of fixtures) {
    test(fixture.name, () => {
        const actual = Array.from(new Exporter().allItemsArray(fixture.state), value => `${value.type}:${value.id}`);
        assert.deepEqual(actual, fixture.expected);
    });
}
