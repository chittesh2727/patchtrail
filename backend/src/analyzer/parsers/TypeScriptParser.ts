import ts from 'typescript';
import {
  classifyModuleRole,
  LanguageParser,
  ParsedSourceSummary,
  RawImport,
} from '../types';

function getScriptKind(filePath: string): ts.ScriptKind {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.tsx')) return ts.ScriptKind.TSX;
  if (lower.endsWith('.jsx')) return ts.ScriptKind.JSX;
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) {
    return ts.ScriptKind.JS;
  }
  return ts.ScriptKind.TS;
}

function getLanguageName(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.tsx')) return 'TypeScript (TSX)';
  if (lower.endsWith('.ts')) return 'TypeScript';
  if (lower.endsWith('.jsx')) return 'JavaScript (JSX)';
  return 'JavaScript';
}

export class TypeScriptJavaScriptParser implements LanguageParser {
  public readonly id = 'ts-js-ast';
  public readonly languageName = 'TypeScript / JavaScript';
  public readonly supportedExtensions = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'];

  public parse(filePath: string, content: string): ParsedSourceSummary {
    const sourceFile = ts.createSourceFile(
      filePath,
      content,
      ts.ScriptTarget.Latest,
      true,
      getScriptKind(filePath)
    );

    const rawImports: RawImport[] = [];
    const exportsSet = new Set<string>();
    let complexity = 1;

    const getLine = (node: ts.Node): number => {
      return sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
    };

    const hasExportModifier = (node: ts.Node): boolean => {
      if (!ts.canHaveModifiers(node)) return false;
      const modifiers = ts.getModifiers(node);
      return Boolean(modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
    };

    const hasDefaultModifier = (node: ts.Node): boolean => {
      if (!ts.canHaveModifiers(node)) return false;
      const modifiers = ts.getModifiers(node);
      return Boolean(modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword));
    };

    const visit = (node: ts.Node): void => {
      // Cyclomatic complexity branches
      if (
        ts.isIfStatement(node) ||
        ts.isForStatement(node) ||
        ts.isForInStatement(node) ||
        ts.isForOfStatement(node) ||
        ts.isWhileStatement(node) ||
        ts.isDoStatement(node) ||
        ts.isCaseClause(node) ||
        ts.isCatchClause(node) ||
        ts.isConditionalExpression(node)
      ) {
        complexity += 1;
      } else if (
        ts.isBinaryExpression(node) &&
        (node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
          node.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
          node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)
      ) {
        complexity += 1;
      }

      // ES imports: import x, { a, b } from './mod'
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
        const importedSymbols: string[] = [];
        const clause = node.importClause;
        if (clause) {
          if (clause.name) {
            importedSymbols.push(clause.name.text);
          }
          if (clause.namedBindings) {
            if (ts.isNamespaceImport(clause.namedBindings)) {
              importedSymbols.push(`* as ${clause.namedBindings.name.text}`);
            } else if (ts.isNamedImports(clause.namedBindings)) {
              for (const el of clause.namedBindings.elements) {
                importedSymbols.push(el.propertyName ? el.propertyName.text : el.name.text);
              }
            }
          }
        }
        rawImports.push({
          specifier: node.moduleSpecifier.text,
          kind: 'es-import',
          importedSymbols,
          line: getLine(node),
        });
      }

      // Re-exports: export { a, b } from './mod' or export * from './mod'
      if (ts.isExportDeclaration(node)) {
        if (node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
          const importedSymbols: string[] = [];
          if (node.exportClause && ts.isNamedExports(node.exportClause)) {
            for (const el of node.exportClause.elements) {
              const name = el.name.text;
              importedSymbols.push(name);
              exportsSet.add(name);
            }
          } else {
            importedSymbols.push('*');
            exportsSet.add('*');
          }
          rawImports.push({
            specifier: node.moduleSpecifier.text,
            kind: 're-export',
            importedSymbols,
            line: getLine(node),
          });
        } else if (node.exportClause && ts.isNamedExports(node.exportClause)) {
          for (const el of node.exportClause.elements) {
            exportsSet.add(el.name.text);
          }
        }
      }

      // export default ...
      if (ts.isExportAssignment(node)) {
        exportsSet.add('default');
      }

      // Exported declarations: function, class, interface, type, enum, const/let/var
      if (hasExportModifier(node)) {
        if (hasDefaultModifier(node)) {
          exportsSet.add('default');
        }
        if (
          (ts.isFunctionDeclaration(node) ||
            ts.isClassDeclaration(node) ||
            ts.isInterfaceDeclaration(node) ||
            ts.isTypeAliasDeclaration(node) ||
            ts.isEnumDeclaration(node)) &&
          node.name
        ) {
          exportsSet.add(node.name.text);
        } else if (ts.isVariableStatement(node)) {
          for (const decl of node.declarationList.declarations) {
            if (ts.isIdentifier(decl.name)) {
              exportsSet.add(decl.name.text);
            } else if (ts.isObjectBindingPattern(decl.name)) {
              for (const el of decl.name.elements) {
                if (ts.isIdentifier(el.name)) exportsSet.add(el.name.text);
              }
            }
          }
        }
      }

      // require('...') and dynamic import('...')
      if (ts.isCallExpression(node)) {
        if (
          ts.isIdentifier(node.expression) &&
          node.expression.text === 'require' &&
          node.arguments.length >= 1 &&
          ts.isStringLiteral(node.arguments[0])
        ) {
          rawImports.push({
            specifier: node.arguments[0].text,
            kind: 'commonjs-require',
            importedSymbols: ['*'],
            line: getLine(node),
          });
        } else if (
          node.expression.kind === ts.SyntaxKind.ImportKeyword &&
          node.arguments.length >= 1 &&
          ts.isStringLiteral(node.arguments[0])
        ) {
          rawImports.push({
            specifier: node.arguments[0].text,
            kind: 'dynamic-import',
            importedSymbols: ['*'],
            line: getLine(node),
          });
        }
      }

      // CommonJS exports: module.exports = ... or exports.foo = ...
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isPropertyAccessExpression(node.left)
      ) {
        const objText = node.left.expression.getText(sourceFile);
        const propName = node.left.name.text;
        if (objText === 'module' && propName === 'exports') {
          if (ts.isObjectLiteralExpression(node.right)) {
            for (const prop of node.right.properties) {
              if (ts.isPropertyAssignment(prop) || ts.isShorthandPropertyAssignment(prop)) {
                if (ts.isIdentifier(prop.name)) exportsSet.add(prop.name.text);
              }
            }
          } else {
            exportsSet.add('default');
          }
        } else if (objText === 'exports' || objText === 'module.exports') {
          exportsSet.add(propName);
        }
      }

      ts.forEachChild(node, visit);
    };

    visit(sourceFile);

    const { role, isTest } = classifyModuleRole(filePath);
    const linesOfCode = content ? content.split(/\r?\n/).length : 0;

    return {
      language: getLanguageName(filePath),
      linesOfCode,
      complexity,
      isTest,
      moduleRole: role,
      exports: Array.from(exportsSet),
      rawImports,
    };
  }
}
