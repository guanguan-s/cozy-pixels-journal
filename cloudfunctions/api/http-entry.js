// HTTP is a separate signed protocol. SDK payloads never authorize callback results.
function createHttpAwareEntry({apiHandler,callbackHandler}){
 return event=>event&&typeof event==='object'&&Object.hasOwn(event,'httpMethod')?callbackHandler(event):apiHandler(event);
}
module.exports={createHttpAwareEntry};
