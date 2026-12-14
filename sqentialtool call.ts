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

const weatherTool = (city: string)  : number  => {
    console.log(`Getting weather for ${city}`);
    return 32;
}

const inputs: InputsUnion1[] = [{
    role: "user",
    content: "What is the weather in gurgaon in noida and in delhi?",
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
        name: 'get_weather',
        description: 'Get the current weather for a given city.',
        parameters: {
            type: 'object',
            properties: {
                city: {
                    type: 'string',
                    description: 'The city to get the weather for.',
                },
            },
            required: ['city'],
        },
    }
]
const client = new OpenRouter({
  apiKey: process.env.API_KEY,
});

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
    throw new Error('No tool calls found in the response');
}

inputs.push(...response.output.map(x =>convertOutputItemToInput(x)));

for (const toolCall of toolCalls) {
    if(toolCall.name !== 'get_weather'){
        throw new Error(`Unexpected tool call: ${toolCall.name}`);
    }
    const city  = JSON.parse(toolCall.arguments).city;
    const weather = weatherTool(city);

    inputs.push({
        type: 'function_call_output',
        callId: toolCall.callId,
        output: weather.toString(),
    })
}

const finalResponse = await client.responses.send({
  responsesRequest: {
    model: 'openrouter/free',
    input: inputs,
    stream: false,
    tools
  },
});

if(!('output' in finalResponse)){
    throw new Error('No output found in the final response');
}

const message = [...finalResponse.output].reverse().find((item) => item.type === 'message');
console.log(message?.content.find((part) => part.type === 'output_text')?.text);