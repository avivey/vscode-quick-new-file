import * as path from 'path';
import * as vscode from 'vscode';
import * as templates from './templates';
import { registerFileMakerProvider, getFileMaker, MakerRunner } from './fileMaker';
import type { QuickNewFileExtensionApi } from './definitions/quick-new-file';



export function activate(context: vscode.ExtensionContext) {
	function d(disposable: vscode.Disposable) {
		context.subscriptions.push(disposable);
	}

	d(vscode.commands.registerTextEditorCommand('quick-new-file.new-file', async (activeEditor, edit) => {

		if (!activeEditor) {
			vscode.window.showErrorMessage("New file must be based on an existing file.");
			return;
		}

		const referenceFile = activeEditor.document;

		if (referenceFile.isUntitled) {
			vscode.window.showErrorMessage("Cannot create new file based on untitled file.");
			return;
		}

		const fileMaker = getFileMaker(referenceFile);

		const extension = path.extname(referenceFile.fileName);

		function validateFilename(input: string) {
			if (/[\s\\/]/.test(input)) {
				return 'Invalid filename';
			}
			// TODO check for file exists
			return null;
		}

		const filename = await vscode.window.showInputBox({
			placeHolder: 'filename',
			prompt: 'Enter new filename.',
			validateInput: validateFilename,
			value: 'newfilename' + extension,
			valueSelection: [0, 'newfilename'.length],
		});

		if (filename === undefined) {
			return;
		}

		const makerRunner = new MakerRunner(referenceFile, filename, fileMaker);

		makerRunner.run();

		const editOps = new vscode.WorkspaceEdit();

		const newFilePath = path.dirname(referenceFile.uri.path) + '/' + filename;
		const uri = referenceFile.uri.with({ path: newFilePath });
		editOps.createFile(uri);

		const content = makerRunner.getBody();
		editOps.insert(uri, new vscode.Position(0, 0), content);


		if (!await vscode.workspace.applyEdit(editOps)) {
			vscode.window.showErrorMessage("Failed to create file.");
			return;
		}

		// TODO explicitly set language

		const newDoc = await vscode.workspace.openTextDocument(uri);
		const editor = await vscode.window.showTextDocument(newDoc);
		editor.selection = makerRunner.selection;

		await makerRunner.postProcess(newDoc);
		await newDoc.save();

	}));

	const extensionApi: QuickNewFileExtensionApi = {
		registerFileMakerProvider,
		/**
		 * File maker that uses a constant string for the value.
		 */
		naiveFileMaker: templates.naiveFileMaker,
	}

	registerFileMakerProvider(templates.BuiltInMakerProvider);

	return extensionApi;
}

export function deactivate() { }
