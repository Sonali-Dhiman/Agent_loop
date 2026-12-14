import { OpenRouter } from '@openrouter/sdk';
import type {FunctionCallOutputItem,
  InputsUnion1,
  OpenAIResponsesRefusalContent,
  OpenResponsesResult,
  OutputFunctionCallItem,
  OutputMessageItem,
  OutputReasoningItem,
  ResponseOutputText,
  ResponsesRequestToolFunction,
 } from '@openrouter/sdk/models';
import { stderr } from 'bun';

const bashExecute = async (command: string)  : Promise<{stdout: string, stderr: string}> => {
    console.log(`Executing bash command: ${command}`);
    try {
        const result = await Bun.$`bash -lc ${command}`.cwd(__dirname).nothrow().quiet();;

        return {
            stdout: result.stdout.toString(),
            stderr: result.stderr.toString(),
        };
    }catch(e){
        return {
            stdout :"",
            stderr: `Error executing command: ${e}`
        }
    }
}

const inputs: InputsUnion1[] = [{
    role: "user",
    content: "Explore this repo to tell me what it does",
}]

function convertOutputItemToInput(
  item: OpenResponsesResult['output'][number],
): InputsUnion1 {
  if (isOutputMessageItem(item)) {
    const content = item.content.filter(isKnownMessageContent);
    if (content.length !== item.content.length) {
      throw new Error('Received an unsupported message content type');
    }
    return { ...item, content };
  }

  if (isFunctionCallOrReasoningItem(item)) {
    return item;
  }

  throw new Error(`Received an unexpected output item: ${item.type}`);
}

function isOutputMessageItem(
  item: OpenResponsesResult['output'][number],
): item is OutputMessageItem {
  return item.type === 'message';
}

function isKnownMessageContent(
  content: OutputMessageItem['content'][number],
): content is OpenAIResponsesRefusalContent | ResponseOutputText {
  return content.type === 'output_text' || content.type === 'refusal';
}

function isFunctionCallOrReasoningItem(
  item: OpenResponsesResult['output'][number],
): item is OutputFunctionCallItem | OutputReasoningItem {
  return item.type === 'function_call' || item.type === 'reasoning';
}

const tools: ResponsesRequestToolFunction[] =[
    {
        type: 'function',
        name: 'bash',
        description: 'Runs a bash command.',
        parameters: {
            type: 'object',
            properties: {
                command: {
                    type: 'string',
                    description: 'The bash command to run.',
                },
  
            },
            required: ['command'],
        },
    }
]
const client = new OpenRouter({
  apiKey: process.env.API_KEY,
});

while(1){
    const response = await client.responses.send({
      responsesRequest: {
        model: 'openrouter/free',
        input: inputs,
        stream: false,
        tools
      },
    });
    
    const toolCalls= response.output.filter((item) => item.type === 'function_call');
    
    if(toolCalls.length === 0){
        
    if(!('output' in response)){
        throw new Error('No output found in the final response');
    }
    
    const message = [...response.output].reverse().find((item) => item.type === 'message');
    console.log(message?.content.find((part) => part.type === 'output_text')?.text);
    break;
    }
    
    inputs.push(...response.output.map(x =>convertOutputItemToInput(x)));
    
    for (const toolCall of toolCalls) {
        if(toolCall.name !== 'bash'){
            throw new Error(`Unexpected tool call: ${toolCall.name}`);
        }
        const command  = JSON.parse(toolCall.arguments).command;
        const bashResult = await bashExecute(command);
    
        inputs.push({
            type: 'function_call_output',
            callId: toolCall.callId,
            output: JSON.stringify(bashResult),
        })
    }
    
}