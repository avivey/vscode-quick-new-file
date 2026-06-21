import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import type { FileMakerProvider, NewFileMaker, NewFileMakerRunner } from './definitions/quick-new-file';
import { naiveFileMaker } from './templates';

const HASHBANG = '#!';

export function getFileMaker(reference: vscode.TextDocument): NewFileMaker {
    for (const provider of providers) {
        const maker = provider.maker(reference);
        if (maker) {
            return maker;
        }
    }

    return naiveFileMaker('');
}

const providers: FileMakerProvider[] = [];

export function registerFileMakerProvider(provider: FileMakerProvider) {
    const order = provider.order();
    for (let i = 0; i < providers.length; i++) {
        if (providers[i].order() > order) {
            providers.splice(i, 0, provider);
            return;
        }
    }
    providers.push(provider);
}

export class MakerRunner implements NewFileMakerRunner {
    public makeExecutable = false;

    private body: string = '';
    /** Update this to position the caret or select text for the user */
    public selection: vscode.Selection = new vscode.Selection(999, 0, 999, 0);

    constructor(
        public reference: vscode.TextDocument,
        public newFileName: string,
        private maker: NewFileMaker,
    ) { }

    run() {
        this.body = this.maker.createNewContent(this);
        this.handleHashbang();
    }

    getBody(): string {
        return this.body;
    }

    getBaseFilename(): string {
        // Is there a simpler way to get the name w/o extension?
        return path.basename(this.newFileName, path.extname(this.newFileName));
    }

    handleHashbang() {
        const line = this.reference.lineAt(0).text;
        if (!line.startsWith(HASHBANG)) {
            return;
        }

        this.body = line + '\n\n' + this.body;
        this.makeExecutable = true;

        this.moveSelection(2);
    }

    async postProcess(document: vscode.TextDocument) {
        if (this.makeExecutable) {
            const stat = await fs.promises.stat(document.fileName);
            const newMode = stat.mode | fs.constants.S_IXUSR | fs.constants.S_IXGRP | fs.constants.S_IXOTH;
            await fs.promises.chmod(document.fileName, newMode);
        }
    }

    /** Move the caret/selection by x lines */
    public moveSelection(lines: number) {
        const anchor = this.selection.anchor.translate(lines);
        const active = this.selection.active.translate(lines);
        this.selection = new vscode.Selection(anchor, active);
    }

    /**
     * Lines are all trimmed of whitespace before examining.
     * After that:
     * - if any `commentMarkers` matches the start of the line, the line is ignored.
     * - if `importRegex' matches the line, it's an import line.
     *
     * Import lines and empty lines between import lines are copied over.
     * Comment lines are not copied.
     * Any other line will stop the import section.
     *
     * Non-comment syntax that precedes the import section - such as `use` or `package`
     * should be added to the "comment" section.
     */
    getImportsSection(
        importRegex: RegExp,
        commentMarkers: string[],
        multilineCommentMarkers: [string, string][]): string[] {

        var imports: string[] = [];
        var inImportSection = false;

        commentMarkers.push('#!');
        const isComment = function (text: string): Boolean {
            for (var j = 0; j < commentMarkers.length; j++) {
                if (text.startsWith(commentMarkers[j])) {
                    return true;
                }
            }
            return false;
        };

        /**
         * @returns comment ending symbol if this line starts a multi-line comment;
         *          `false` if this is isn't a start of a multi-line comment.
         */
        const isMultilineComment = function (text: string) {
            for (var j = 0; j < multilineCommentMarkers.length; j++) {
                if (text.startsWith(multilineCommentMarkers[j][0])) {
                    return multilineCommentMarkers[j][1];
                }
            }
            return false;
        };

        main_loop:
        for (var i = 0; i < this.reference.lineCount; i++) {
            const line = this.reference.lineAt(i).text.trim();

            if (isComment(line)) {
                continue;
            }

            const multilineCommentTerminator = isMultilineComment(line);
            if (multilineCommentTerminator) {
                // seek to end of comment...
                while (i < this.reference.lineCount - 1) {
                    i++;
                    const line = this.reference.lineAt(i).text;
                    if (line.includes(multilineCommentTerminator)) {
                        continue main_loop;
                    }
                }
            }

            if (line.length === 0) {
                if (inImportSection) {
                    imports.push(line);
                }
                continue;
            }

            if (importRegex.test(line)) {
                inImportSection = true;
                imports.push(line);
                continue;
            }

            // First non-import line
            inImportSection = false;
            break;
        }

        imports.push('');

        return imports;
    }

}
