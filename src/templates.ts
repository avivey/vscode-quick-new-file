import * as vscode from 'vscode';

import * as utils from './utils';


import { FileMakerProvider, NewFileMaker, NewFileMakerRunner } from './definitions/quick-new-file';

const HASHBANG = '#!';


export const BuiltInMakerProvider: FileMakerProvider = {
    maker(r) { return getFileMaker(r); },
    order() { return 1000; }
};


function getFileMaker(reference: vscode.TextDocument): NewFileMaker | null {
    switch (reference.languageId) {
        case 'go':
            return new GoFileMaker();
        case 'php':
            return naiveFileMaker('<?php\n\n');
        case 'java':
            return new JavaFileMaker();
        case 'shellscript':
            return shellscriptFileMaker;
        case 'python':
            return pythonFileMaker;
    }

    return null;
}

export function naiveFileMaker(content: string): NewFileMaker {
    class Maker implements NewFileMaker {
        createNewContent(runner: NewFileMakerRunner) {
            return content;
        }
    }
    return new Maker();
}


/**
 * File maker for languages that require no boilerplate - only "imports" are copied.
 */
export function simpleFileMaker(
    importRegex: RegExp,
    commentMarkers: string[],
    multilineCommentMarkers: [string, string][]): NewFileMaker {

    class Maker implements NewFileMaker {
        createNewContent(runner: NewFileMakerRunner) {
            const imports = runner.getImportsSection(importRegex, commentMarkers, multilineCommentMarkers);

            var text = utils.dedupStringArray(imports);
            return text.join('\n') + '\n';
        }
    }
    return new Maker();
}


function getPackageDeclaration(keyword: string, reference: vscode.TextDocument): string[] {
    for (var i = 0; i < reference.lineCount; i++) {
        const line = reference.lineAt(i).text.trim();
        if (line.startsWith(keyword)) {
            return [line, ''];
        }
    }
    return [];
}

class GoFileMaker implements NewFileMaker {
    createNewContent(runner: NewFileMakerRunner) {
        const packageLine = getPackageDeclaration('package', runner.reference) || ['package main', ''];
        const imports = this.getImports(runner.reference);

        var buildConstraints: string[] = [];
        for (var i = 0; i < runner.reference.lineCount; i++) {
            const line = runner.reference.lineAt(i).text.trim();
            if (/^\/\/\s*\+build/.test(line)) {
                buildConstraints.push(line);
            } else if (line.startsWith(HASHBANG) || line.startsWith('//') || line.length === 0) {
                continue;
            } else {
                break;
            }
        }
        if (buildConstraints.length) {
            buildConstraints.push('');
        }
        var text: string[] = [];
        text = text.concat(buildConstraints, packageLine, imports);
        return utils.dedupStringArray(text).join('\n') + '\n';
    }

    getImports(reference: vscode.TextDocument): string[] {
        var imports: string[] = [];
        var inImportSection = false;

        for (var i = 0; i < reference.lineCount; i++) {
            const line = reference.lineAt(i).text.trim();
            if (line.startsWith(HASHBANG) || line.startsWith('//') || line.startsWith('package')) {
                continue;
            }
            if (line.length === 0) {
                if (inImportSection) {
                    imports.push(line);
                }
                continue;
            }

            if (/^import\s*\(.*\)/.test(line)) {
                inImportSection = true;
                imports.push(line);
            } else if (/^import\s*\(/.test(line)) {
                // import list
                inImportSection = true;
                imports.push(line);
                while (i < reference.lineCount - 1) {
                    i++;
                    const line = reference.lineAt(i).text;
                    imports.push(line);
                    if (/\)/.test(line)) {
                        break;
                    }
                }
            } else if (line.startsWith('import')) {
                inImportSection = true;
                imports.push(line);
            } else {
                // First non-import line
                inImportSection = false;
                break;
            }
        }

        imports.push('');

        return imports;
    }
}

class JavaFileMaker implements NewFileMaker {
    createNewContent(runner: NewFileMakerRunner): string {
        const packageLine = getPackageDeclaration('package', runner.reference);

        const className = runner.getBaseFilename();

        const imports = runner.getImportsSection(
            /^import\s/,
            ['//', 'package'],
            [['/*', '*/']]);
        const classBoilerplate = ['public class ' + className + ' {', '', '}'];

        var text: string[] = [];
        text = text.concat(packageLine, imports, classBoilerplate);
        text = utils.dedupStringArray(text);


        const lineCount = text.length;
        runner.selection = new vscode.Selection(lineCount - 2, 0, lineCount - 2, 0);
        return text.join('\n').trim() + '\n';;
    }
}

/**
 *  For shell, `set` statements effect the behavior of the interpreter; `source` statements are effectively imports.
 *  The base class handles interpreter selection (`#!`).
 */
const shellscriptFileMaker = simpleFileMaker(/^set|^\. |^source\s/, ['#'], []);
const pythonFileMaker = simpleFileMaker(
    /^from\s.*import\s|^import\s/,
    ['#'],
    [["'''", "'''"], ['"""', '"""']]);
