import * as vscode from 'vscode';

/** This is the API returned from `activate` */
export interface QuickNewFileExtensionApi {
    registerFileMakerProvider(provider: FileMakerProvider): void;

    /**
     * File maker that uses a constant string for the value.
     */
    naiveFileMaker: (body:string) => NewFileMaker,
}

/**
 * Provide a FileMaker instance that works for this reference. Null if this doesn't apply.
 * @param reference The file we're copying
 */
export interface FileMakerProvider {
    maker(reference: vscode.TextDocument): NewFileMaker | null;

    /**
     * The order in which TemplateExtensions are evaluated for matching (lower numbers first).
     * The built-in templates are at order 1000.
     */
    order(): number;
}

export interface NewFileMaker {
    /**
     * return content of new file.
     * Can use `runner.reference` to read the file we're copying from, and `runner.newFileName` for the name of the new file.
     * Can also update `runner.selection` to put the cursor somewhere useful.
     */
    createNewContent(runner: NewFileMakerRunner): string;
}



export interface NewFileMakerRunner {
    /** If set to true, well chmod +x the new file. */
    makeExecutable: boolean;

    /** Original file */
    reference: vscode.TextDocument;

    /** Full name of newly created file */
    newFileName: string;

    /** Basename of new file (without path and extension)  */
    getBaseFilename(): string;

    /** Update this to position the caret or select text for the user */
    selection: vscode.Selection;

    /** Move the caret/selection by x lines */
    moveSelection(lines: number): void;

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
        multilineCommentMarkers: [string, string][]
    ): string[];
}
