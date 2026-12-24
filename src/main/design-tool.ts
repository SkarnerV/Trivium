import type {
  ExtensionAPI,
  ToolDefinition,
} from '@earendil-works/pi-coding-agent';
import {Type} from 'typebox';
import type {DesignAnswer, DesignQuestion} from '../shared/protocol.ts';
import {MAX_SIDE} from './canvas.ts';
import {MAX_BOARDS, saveDesign, type SavedDesign} from './designs.ts';

/** What the design tool reaches in Trivium, for one session. */
export interface DesignToolHost {
  /** The folder the session's drafts go in. */
  dir(): string;
  /** Shows a canvas in the session's Preview panel. */
  show(file: string): void;
  /** Asks the user about a canvas. Undefined when they close the question, or the run stops. */
  ask(
    question: DesignQuestion,
    signal?: AbortSignal,
  ): Promise<DesignAnswer | undefined>;
}

/** What a design call leaves in the conversation: its canvas, to open again, and the board the user picked. */
export interface DesignDetails {
  canvas: string;
  picked?: string;
}

const parameters = Type.Object({
  name: Type.String({
    description:
      'What the design is of, such as "Notification settings". A call with the same name adds to that design; a new name starts another.',
  }),
  question: Type.Optional(
    Type.String({
      description:
        'What the user should decide, such as "Which layout should I build?". The run waits until they answer. Leave it out to show the boards and carry on.',
    }),
  ),
  css: Type.Optional(
    Type.String({
      description:
        "Styles every board shares: the project's colors, type, spacing and components. Send them once; later calls keep them unless they send new ones.",
    }),
  ),
  boards: Type.Array(
    Type.Object({
      title: Type.String({
        description:
          'A short name the user can choose by, such as "Table by channel". A board with the same title in this design is replaced.',
      }),
      html: Type.String({
        description:
          'The page: the content of its body, or a whole document. It fills exactly the size given.',
      }),
      width: Type.Number({
        description: 'In CSS pixels: 1280 for a desktop page, 390 for a phone.',
        minimum: 1,
        maximum: MAX_SIDE,
      }),
      height: Type.Number({
        description: 'In CSS pixels: 800 for a desktop page, 844 for a phone.',
        minimum: 1,
        maximum: MAX_SIDE,
      }),
    }),
    {minItems: 1, maxItems: MAX_BOARDS},
  ),
});

const DESCRIPTION = [
  'Draws screens as HTML pages on a canvas beside the conversation, and can wait for the user to choose one. People decide how something looks by seeing it, so call this wherever you would otherwise describe a layout in words or ask about one in text.',
  'Call it before you build a new page, panel, dialog or view, or change how one is laid out, when there is more than one reasonable way to do it, also when the user did not ask for a design. Call it too when they ask for a design, a mockup or variations.',
  "Don't call it when the user already said how it should look or gave you a design to follow, or for wording, spacing, a color or a bug fix.",
  'To let the user choose, pass a question with two or three boards that lay the same screen out differently, not the same layout in other colors. To show a flow of several screens, leave the question out.',
  "First read the project's theme, components and a screen like the new one, and draw with their colors, type, spacing, icons and wording, and with realistic content. The user should be looking at their own app.",
  'Boards load nothing from the network: draw icons as inline SVG and use system fonts. Their scripts run.',
  'When the user asks for a change, call this again with the same name and only the boards that change; the others stay. Drafts are kept with the session, outside the project. If the user wants to keep a design, copy its folder into the project.',
].join('\n');

/**
 * The agent's way to show what an interface would look like before building it. It draws the choices, the user picks
 * one on the canvas or in the conversation, and the agent builds that one. When to draw is in the tool's description
 * rather than the system prompt, so the model reads it where it decides what to call.
 */
export function designTool(host: DesignToolHost) {
  return (pi: ExtensionAPI) => {
    const tool: ToolDefinition<typeof parameters, DesignDetails> = {
      name: 'design',
      label: 'Design',
      description: DESCRIPTION,
      promptSnippet:
        'design: draw how a screen could look on a canvas, and let the user choose',
      parameters,
      // One question at a time.
      executionMode: 'sequential',
      async execute(_id, params, signal) {
        const design = await saveDesign(host.dir(), params);
        host.show(design.file);
        const title = params.question?.trim();
        if (!title) {
          return result(shown(params.name, design), {canvas: design.file});
        }
        const answer = await host.ask(
          {
            title,
            canvas: design.file,
            boards: design.boards.map(({file, title}) => ({file, title})),
          },
          signal,
        );
        const picked =
          answer && 'board' in answer
            ? design.boards.find(board => board.file === answer.board)
            : undefined;
        return result(
          picked
            ? `The user picked "${picked.title}". Build it to match that board: ${picked.path}`
            : answered(params.name, answer),
          {canvas: design.file, picked: picked?.title},
        );
      },
    };
    pi.registerTool(tool);
  };
}

function result(text: string, details: DesignDetails) {
  return {content: [{type: 'text' as const, text}], details};
}

function shown(name: string, {boards}: SavedDesign): string {
  return [
    `"${name}" is on screen in the Preview panel, with ${boards.length === 1 ? '1 board' : `${boards.length} boards`}:`,
    ...boards.map(board => `- ${board.title}: ${board.path}`),
  ].join('\n');
}

/** What an answer other than a board means for the agent. */
function answered(name: string, answer: DesignAnswer | undefined): string {
  if (answer && 'change' in answer) {
    return `The user wants a change before choosing:\n\n${answer.change}\n\nCall design again with the name "${name}" and only the boards this changes, and ask again.`;
  }
  if (answer && 'youPick' in answer) {
    return 'The user leaves the choice to you. Take the board that fits the project best, say which one and why in a sentence, and build it.';
  }
  return "The user closed the question without choosing. Don't build any of these yet. Ask how they want to go on.";
}
